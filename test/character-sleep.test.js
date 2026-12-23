import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Miniflare } from 'miniflare';
import {
  applyCharacterUpdate,
  CHARACTER_CATEGORIES,
  CREATOR_BASELINE,
  decayCharacterTraits,
  DRIFT_GUARDS,
  ensureCharacterTables,
  listCharacterTraits,
  publicCharacterSheet,
} from '../worker/character-sheet.js';
import { ensureCognitionTables, listThreads, recordMemory, recordStagnation, upsertThread } from '../worker/cognition-store.js';
import { MEMORY_CAPS, runSleepConsolidation } from '../worker/sleep-consolidation.js';
import { operator } from '../worker/operator.js';

const runtime = new Miniflare({
  cf: false, enableDevRegistry: false, telemetry: { enabled: false },
  workers: [{ config: { name: 'character-sleep-tests', compatibilityDate: '2025-11-01',
    manifest: { mainModule: 'index.js', modules: { 'index.js': { type: 'esm', contents: 'export default {fetch(){return new Response("ok")}}' } } },
    env: { CHAR_A: { type: 'd1', id: 'CHAR_A' }, SLEEP_B: { type: 'd1', id: 'SLEEP_B' }, FALLBACK_C: { type: 'd1', id: 'FALLBACK_C' } } } }]
});

let dbA, dbB, dbC;
before(async () => {
  dbA = await runtime.getD1Database('CHAR_A');
  dbB = await runtime.getD1Database('SLEEP_B');
  dbC = await runtime.getD1Database('FALLBACK_C');
});
after(() => runtime.dispose());

test('idempotent 0013 character/sleep bootstrap runs twice safely with no d1_migrations and seeds all 8 categories', async () => {
  assert.equal(await ensureCharacterTables(dbA), true);
  assert.equal(await ensureCharacterTables(dbA), true);
  const sheet = await publicCharacterSheet(dbA);
  assert.equal(sheet.counts.creator, CREATOR_BASELINE.length);
  assert.equal(sheet.counts.selfDeveloped, 0);
  for (const cat of CHARACTER_CATEGORIES) {
    assert.ok(sheet.categories[cat].creator.length >= 1, `creator baseline seeded for ${cat}`);
  }
});

test('all 5 drift guards enforce baseline immutability, 60% drift cap, baseline+2 cap, 12h cooldown, and evidence floor', async () => {
  const evidence = new Set(['ep-1', 'ep-2', 'ep-3', 'ep-4', 'ep-5']);
  const t0 = 1_700_000_000_000;

  // Guard 1: Immutable creator baseline
  const g1 = await applyCharacterUpdate(dbA, {
    id: 'base-like-curious', category: 'like', text: 'Overwritten by AI', evidenceIds: ['ep-1', 'ep-2'],
  }, { slot: 10, nowMs: t0, validEvidenceIds: evidence });
  assert.equal(g1.applied, false);
  assert.equal(g1.reason, 'immutable_creator_baseline');

  // Guard 5: Evidence floor rejects fabricated/unsupported traits (<2 verified IDs)
  const g5 = await applyCharacterUpdate(dbA, {
    id: 'self-like-fake', category: 'like', text: 'Loves skydiving', evidenceIds: ['nonexistent-id'],
  }, { slot: 10, nowMs: t0, validEvidenceIds: evidence });
  assert.equal(g5.applied, false);
  assert.equal(g5.reason, 'insufficient_evidence');

  // Guard 2: Max drift bound (>60% shift from baselineValue rejected)
  const g2 = await applyCharacterUpdate(dbA, {
    id: 'self-pref-drift', category: 'preferences', text: 'Extreme shift', baselineValue: 0.2, numericValue: 0.95, evidenceIds: ['ep-1', 'ep-2'],
  }, { slot: 10, nowMs: t0, validEvidenceIds: evidence });
  assert.equal(g2.applied, false);
  assert.equal(g2.reason, 'max_drift_exceeded');

  // Valid addition succeeds
  const add1 = await applyCharacterUpdate(dbA, {
    id: 'self-pref-1', category: 'preferences', text: 'Enjoys sketching by Mercury Lake at dusk',
    baselineValue: 0.5, numericValue: 0.7, evidenceIds: ['ep-1', 'ep-2'],
  }, { slot: 10, nowMs: t0, validEvidenceIds: evidence });
  assert.equal(add1.applied, true);
  assert.equal(add1.action, 'added');

  // Guard 4: 12h cooldown rejects immediate update to same trait
  const g4 = await applyCharacterUpdate(dbA, {
    id: 'self-pref-1', category: 'preferences', text: 'Updated too soon',
    baselineValue: 0.5, numericValue: 0.75, evidenceIds: ['ep-3'],
  }, { slot: 11, nowMs: t0 + 60_000, validEvidenceIds: evidence });
  assert.equal(g4.applied, false);
  assert.equal(g4.reason, 'evolution_cooldown_12h');

  // After 12h cooldown, update succeeds and appends revision history
  const upd1 = await applyCharacterUpdate(dbA, {
    id: 'self-pref-1', category: 'preferences', text: 'Enjoys sketching reflections by Mercury Lake at dusk',
    baselineValue: 0.5, numericValue: 0.75, confidence: 0.85, evidenceIds: ['ep-3'], note: 'Confirmed on second dusk visit',
  }, { slot: 80, nowMs: t0 + DRIFT_GUARDS.cooldownMs + 1000, validEvidenceIds: evidence });
  assert.equal(upd1.applied, true);
  assert.equal(upd1.action, 'updated');

  // Guard 3: Category trait cap (baseline + 2). Add 2nd self-developed preference -> allowed
  const add2 = await applyCharacterUpdate(dbA, {
    id: 'self-pref-2', category: 'preferences', text: 'Likes testing code before sunset', evidenceIds: ['ep-1', 'ep-2'],
  }, { slot: 81, nowMs: t0 + DRIFT_GUARDS.cooldownMs + 2000, validEvidenceIds: evidence });
  assert.equal(add2.applied, true);

  // 3rd self-developed preference with only 2 evidence IDs is rejected (tie does not displace)
  const g3Reject = await applyCharacterUpdate(dbA, {
    id: 'self-pref-3', category: 'preferences', text: 'Weak third preference', evidenceIds: ['ep-1', 'ep-2'],
  }, { slot: 82, nowMs: t0 + DRIFT_GUARDS.cooldownMs + 3000, validEvidenceIds: evidence });
  assert.equal(g3Reject.applied, false);
  assert.equal(g3Reject.reason, 'category_trait_cap');

  // 3rd preference with 4 evidence IDs competitively displaces weakest self-developed trait (self-pref-2)
  const g3Win = await applyCharacterUpdate(dbA, {
    id: 'self-pref-4', category: 'preferences', text: 'Strongly prefers interactive experiments over reading', evidenceIds: ['ep-1', 'ep-2', 'ep-3', 'ep-4'],
  }, { slot: 83, nowMs: t0 + DRIFT_GUARDS.cooldownMs + 4000, validEvidenceIds: evidence });
  assert.equal(g3Win.applied, true);

  // Decay retires unreinforced self-developed traits after 30 days, never creator traits
  const retired = await decayCharacterTraits(dbA, { slot: 83 + DRIFT_GUARDS.decaySlots + 10, nowMs: t0 + 999_999_999 });
  assert.ok(retired.includes('self-pref-1') && retired.includes('self-pref-4'));
  const remaining = await listCharacterTraits(dbA, { status: 'active' });
  assert.ok(remaining.every(t => t.origin === 'creator'));
});

test('belief revision history, relationship updates, and ambition thread links persist cleanly', async () => {
  const evidence = new Set(['m-1', 'm-2', 'm-3']);
  const t0 = 1_700_100_000_000;
  await applyCharacterUpdate(dbA, {
    id: 'self-belief-audio', category: 'beliefs', text: 'WebAudio oscillators feel more alive with gentle detune',
    confidence: 0.65, evidenceIds: ['m-1', 'm-2'], note: 'First synth test',
  }, { slot: 100, nowMs: t0, validEvidenceIds: evidence });

  await applyCharacterUpdate(dbA, {
    id: 'self-belief-audio', category: 'beliefs', text: 'WebAudio oscillators need slight detune and low-pass filtering',
    confidence: 0.88, evidenceIds: ['m-3'], note: 'Second synth test confirmed',
  }, { slot: 180, nowMs: t0 + DRIFT_GUARDS.cooldownMs + 5000, validEvidenceIds: evidence });

  await applyCharacterUpdate(dbA, {
    id: 'self-ambition-synth', category: 'ambitions', text: 'Build a multi-voice generative synth in the workshop',
    linkedThreadId: 'thread-synth-1', evidenceIds: ['m-1', 'm-2'],
  }, { slot: 181, nowMs: t0 + DRIFT_GUARDS.cooldownMs + 6000, validEvidenceIds: evidence });

  const sheet = await publicCharacterSheet(dbA);
  const belief = sheet.categories.beliefs.selfDeveloped.find(b => b.id === 'self-belief-audio');
  assert.equal(belief.confidence, 0.88);
  assert.equal(belief.revisionHistory.length, 2);
  const ambition = sheet.categories.ambitions.selfDeveloped.find(a => a.id === 'self-ambition-synth');
  assert.equal(ambition.linkedThreadId, 'thread-synth-1');
});

test('real sleep consolidation promotes episodes, merges revises_id, decays weak memories, parks stale threads, and audits runs', async () => {
  await ensureCognitionTables(dbB);
  await ensureCharacterTables(dbB);

  // Seed existing long-term memory + old weak memory + unconsolidated working episodes
  await recordMemory(dbB, { id: 'lt-base', memoryType: 'semantic', tier: 'long_term', text: 'Canvas animation needs requestAnimationFrame loop timing', salience: 1.5, consolidated: true, createdSlot: 10 });
  await recordMemory(dbB, { id: 'lt-weak', memoryType: 'episodic', tier: 'long_term', text: 'Saw a passing cloud', salience: 0.25, halfLifeDays: 2, consolidated: true, createdSlot: 1 });
  await recordMemory(dbB, { id: 'ep-merge', memoryType: 'semantic', tier: 'working', text: 'Canvas animation needs fixed delta time inside requestAnimationFrame loop', salience: 1.6, revisesId: 'lt-base', consolidated: false, createdSlot: 1000 });
  await recordMemory(dbB, { id: 'ep-promote-1', memoryType: 'episodic', tier: 'working', text: 'Failed to compile shader because uniform was missing', tags: ['failure'], salience: 1.8, consolidated: false, createdSlot: 1001 });
  await recordMemory(dbB, { id: 'ep-promote-2', memoryType: 'episodic', tier: 'working', text: 'Failed again on vertex attribute layout mismatch', tags: ['failure'], salience: 1.7, consolidated: false, createdSlot: 1002 });

  // Stale active thread should be parked to waiting_room (0 load)
  await upsertThread(dbB, { id: 'th-stale', kind: 'question', status: 'active', title: 'Old unanswered question', priority: 1.0, attentionCost: 1.0, updatedSlot: 950 });
  await recordStagnation(dbB, { slot: 1001, dimension: 'failure_loop', signature: 'program:shader', repeatCount: 2, similarity: 0.9, moodPenalty: -0.1 });

  const report = await runSleepConsolidation({
    db: dbB,
    slot: 1010,
    nowMs: 1_700_200_000_000,
    usedNeurons: 200,
  });

  assert.equal(report.tier, 'deterministic');
  assert.equal(report.episodesReviewed, 3);
  assert.equal(report.memoriesMerged, 1);
  assert.equal(report.memoriesPromoted, 2);
  assert.ok(report.memoriesDecayed >= 1);
  assert.equal(report.threadsParked, 1);
  assert.ok(report.applied.length >= 1, 'failure episodes produced evidence-backed belief');

  // Verify stale thread parked to waiting_room
  const threads = await listThreads(dbB, { statuses: ['waiting_room'] });
  assert.ok(threads.some(t => t.id === 'th-stale'));

  // Verify auditable sleep_consolidation_runs & cognitive_sleep_log rows
  const auditRow = await dbB.prepare('SELECT * FROM sleep_consolidation_runs WHERE slot = 1010').first();
  assert.equal(auditRow.episodes_reviewed, 3);
  assert.equal(auditRow.memories_merged, 1);
  const logRow = await dbB.prepare('SELECT * FROM cognitive_sleep_log WHERE slot = 1010').first();
  assert.equal(logRow.status, 'consolidated:deterministic');
});

test('sleep consolidation degrades gracefully 70B -> 8B -> deterministic under 8,500 neuron cap without crashing', async () => {
  await ensureCognitionTables(dbC);
  await ensureCharacterTables(dbC);
  await recordMemory(dbC, { id: 'ep-fb-1', memoryType: 'semantic', tier: 'working', text: 'Studied audio synthesis filters', tags: ['study'], salience: 1.5, consolidated: false, createdSlot: 50 });
  await recordMemory(dbC, { id: 'ep-fb-2', memoryType: 'semantic', tier: 'working', text: 'Studied biquad resonance math', tags: ['study'], salience: 1.5, consolidated: false, createdSlot: 51 });

  const calledModels = [];
  const fakeEnv = {
    AI_MODE: 'cloudflare',
    AI_ACCOUNT_POLICY: 'dedicated-free-ledger-only',
    AI: {
      async run(model) {
        calledModels.push(model);
        return {
          response: JSON.stringify({
            summary: 'Reflected on synthesis math.',
            proposals: [{
              id: 'self-int-synth', category: 'interests', text: 'Growing interest in digital audio filters',
              confidence: 0.75, evidenceIds: ['ep-fb-1', 'ep-fb-2'],
            }],
          }),
          usage: { prompt_tokens: 200, completion_tokens: 60 },
        };
      },
    },
  };

  // Near qualityReserve -> downgrades to 8B fast tier
  const fastRun = await runSleepConsolidation({
    db: dbC, env: fakeEnv, slot: 60, nowMs: 1_700_300_000_000,
    usedNeurons: operator.scheduledNeurons - 400,
  });
  assert.equal(fastRun.tier, 'fast');
  assert.equal(calledModels[0], operator.fastModel);
  assert.ok(fastRun.neuronsUsed > 0 && fastRun.neuronsUsed < 20);

  // Near 8,500 hard cap -> skips AI completely and runs 0-neuron deterministic pass
  await recordMemory(dbC, { id: 'ep-fb-3', memoryType: 'episodic', tier: 'working', text: 'Failed render test', tags: ['failure'], salience: 1.6, consolidated: false, createdSlot: 65 });
  const detRun = await runSleepConsolidation({
    db: dbC, env: fakeEnv, slot: 70, nowMs: 1_700_350_000_000,
    usedNeurons: 8490,
  });
  assert.equal(detRun.tier, 'deterministic');
  assert.equal(detRun.neuronsUsed, 0);
  assert.equal(calledModels.length, 1);
});
