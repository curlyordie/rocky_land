import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Miniflare } from 'miniflare';
import { MODELS, neuronsFor, routeTier, validPolicy, worstCaseNeurons } from '../worker/ai.js';
import { operator } from '../worker/operator.js';
import { buildDelta, snapshotWorld } from '../worker/cognition-delta.js';
import { validateDecision } from '../worker/cognition-guard.js';
import {
  activeAttentionLoad,
  computeAttentionCapacity,
  ensureCognitionTables,
  listThreads,
  loadCognitiveState,
  queryRelevantMemories,
  recentStagnation,
  recordMemory,
  resurfaceWaitingThreads,
  upsertThread,
} from '../worker/cognition-store.js';
import { guardCognitiveDecision, runCognitiveCycle } from '../worker/cognition-loop.js';

const runtime = new Miniflare({
  cf: false, enableDevRegistry: false, telemetry: { enabled: false },
  workers: [{ config: { name: 'cognition-core-tests', compatibilityDate: '2025-11-01',
    manifest: { mainModule: 'index.js', modules: { 'index.js': { type: 'esm', contents: 'export default {fetch(){return new Response("ok")}}' } } },
    env: { COG_A: { type: 'd1', id: 'COG_A' }, COG_B: { type: 'd1', id: 'COG_B' } } } }]
});

let dbA;
let dbB;

before(async () => {
  dbA = await runtime.getD1Database('COG_A');
  dbB = await runtime.getD1Database('COG_B');
});

after(() => runtime.dispose());

test('idempotent D1 cognition schema bootstrap runs twice safely with no d1_migrations table', async () => {
  assert.equal(await ensureCognitionTables(dbA), true);
  assert.equal(await ensureCognitionTables(dbA), true);
  // Fresh DB also bootstraps cleanly via loadCognitiveState
  const initial = await loadCognitiveState(dbB);
  assert.equal(initial.slot, 0);
  assert.ok(initial.mood >= -1 && initial.mood <= 1);
  assert.ok(initial.energy >= -1 && initial.energy <= 1);
});

test('DELTA diffing ignores unchanged noise and fires on salient shifts', () => {
  const baseResident = {
    slot: 10, location: 'home', energy: 80, hydration: 75, fullness: 75,
    ricky: { fullness: 80, water: 85 },
    experience: { action: 'quiet' },
    life: { mood: { kind: 'steady' }, direction: { want: 'Sketch lake', steps: [{ tool: 'sketch' }], results: [] }, lesson: { at: 5, topic: 'Optics' } },
  };
  const snap1 = snapshotWorld(baseResident);
  const snapSame = snapshotWorld({ ...baseResident, slot: 11, energy: 78, hydration: 73 });
  const quietDelta = buildDelta(snap1, snapSame, { slot: 11, lastWakeSlot: 10 });
  assert.equal(quietDelta.hasChange, false);
  assert.equal(quietDelta.triggers.length, 0);

  // Salient shifts: need threshold + failure + visitor
  const snapSalient = snapshotWorld({
    ...baseResident, slot: 12, energy: 25,
    life: { ...baseResident.life, direction: { want: 'Sketch lake', steps: [], results: [{ status: 'failed', text: 'Canvas empty' }] } },
  }, { visitor: { name: 'Euan' } });
  const hotDelta = buildDelta(snap1, snapSalient, { slot: 12, lastWakeSlot: 10 });
  assert.equal(hotDelta.hasChange, true);
  assert.ok(hotDelta.triggers.includes('need_threshold'));
  assert.ok(hotDelta.triggers.includes('action_failed'));
  assert.ok(hotDelta.triggers.includes('visitor_event'));
  assert.ok(hotDelta.salience >= 0.85);
});

test('2-tier model router respects 8,500 neuron/day hard cap, verified pricing, and reserve fallback', () => {
  assert.equal(operator.dailyNeurons, 8500);
  assert.equal(validPolicy(operator), true);
  // Verified Cloudflare pricing: 8B fast is ~6x cheaper than 70B quality
  const cost70b = neuronsFor({ prompt_tokens: 1000, completion_tokens: 200 }, MODELS.quality);
  const cost8b = neuronsFor({ prompt_tokens: 1000, completion_tokens: 200 }, MODELS.fast);
  assert.equal(cost70b, Math.ceil(1000 * 0.026668 + 200 * 0.204805));
  assert.equal(cost8b, Math.ceil(1000 * 0.004119 + 200 * 0.034868));
  assert.ok(cost8b < cost70b / 5);
  assert.ok(operator.fastReservation >= worstCaseNeurons({ ...operator, model: MODELS.fast }, MODELS.fast));

  // Skip on unchanged state
  const rSkip = routeTier({ delta: { hasChange: false, salience: 0, triggers: [] }, usedNeurons: 0 });
  assert.equal(rSkip.tier, 'skip');
  assert.equal(rSkip.reservation, 0);

  // Fast on routine curiosity idle
  const rFast = routeTier({ delta: { hasChange: true, salience: 0.45, triggers: ['curiosity_idle'] }, usedNeurons: 500 });
  assert.equal(rFast.tier, 'fast');
  assert.equal(rFast.model, MODELS.fast);

  // Quality on salient failure recovery when budget healthy
  const rQual = routeTier({ delta: { hasChange: true, salience: 0.9, triggers: ['action_failed'] }, usedNeurons: 500 });
  assert.equal(rQual.tier, 'quality');
  assert.equal(rQual.model, MODELS.quality);

  // Downgrades quality -> fast when remaining scheduled budget drops below qualityReserve
  const rDowngrade = routeTier({
    delta: { hasChange: true, salience: 0.9, triggers: ['action_failed'] },
    usedNeurons: operator.scheduledNeurons - 400,
  });
  assert.equal(rDowngrade.tier, 'fast');
  assert.equal(rDowngrade.reason, 'downgraded_to_fast_reserve');

  // Downgrades to skip cleanly before hitting 8,500 hard cap
  const rExhausted = routeTier({
    delta: { hasChange: true, salience: 0.95, triggers: ['visitor_event'] },
    usedNeurons: 8490,
  });
  assert.equal(rExhausted.tier, 'skip');
  assert.equal(rExhausted.reason, 'budget_reserve_reached');
});

test('attention capacity scales with fatigue, waiting room carries 0 load and resurfaces on trigger', async () => {
  const tiredCap = computeAttentionCapacity(10);   // 10% energy -> 2.4
  const restedCap = computeAttentionCapacity(100); // 100% energy -> 6.0
  assert.ok(tiredCap < 3 && restedCap === 6);

  // Fill tired capacity with 2 active threads (cost 1.5 each -> 2nd overflows to waiting_room)
  const t1 = await upsertThread(dbA, { id: 't-active-1', kind: 'project', status: 'active', title: 'Build synth', attentionCost: 1.5, updatedSlot: 1 }, { attentionCapacity: tiredCap });
  const t2 = await upsertThread(dbA, { id: 't-wait-1', kind: 'question', status: 'active', title: 'Study shaders', detail: 'glsl water reflection', attentionCost: 1.5, resurfaceTrigger: 'topic:shader', updatedSlot: 1 }, { attentionCapacity: tiredCap });
  assert.equal(t1.status, 'active');
  assert.equal(t2.status, 'waiting_room');

  // Waiting room carries 0 attention load
  const all = await listThreads(dbA, { statuses: ['active', 'waiting_room'] });
  assert.equal(activeAttentionLoad(all), 1.5);

  // Once rested (capacity 6.0) and matching topic arrives, waiting thread resurfaces
  const resurfaced = await resurfaceWaitingThreads(dbA, {
    slot: 10,
    delta: { triggers: ['new_study'] },
    keywords: ['shader', 'reflection'],
    attentionCapacity: restedCap,
  });
  assert.equal(resurfaced.length, 1);
  assert.equal(resurfaced[0].id, 't-wait-1');
  assert.equal(resurfaced[0].status, 'active');
});

test('post-THINK stagnation detector blocks structural repetition & failure loops with diminishing reward', async () => {
  const repeated = { want: 'Build noughts and crosses grid', steps: [{ tool: 'prototype', subject: 'noughts crosses 3x3 grid', doing: 'make grid game' }] };
  const recent = [
    { want: 'Make noughts and crosses game', steps: [{ tool: 'prototype', subject: 'noughts crosses grid', doing: 'build grid' }] },
    { want: 'Another noughts and crosses board', steps: [{ tool: 'prototype', subject: 'noughts crosses 3x3', doing: 'grid game' }] },
  ];
  const verdict = validateDecision({ decision: repeated, recentDecisions: recent, slot: 20 });
  assert.equal(verdict.accepted, false);
  assert.equal(verdict.blocked, true);
  assert.equal(verdict.reason, 'structural_repetition');
  assert.ok(verdict.moodDelta < 0);
  assert.ok(verdict.rewardMultiplier < 0.5);
  assert.equal(verdict.stagnationEvidence.dimension, 'creative');

  // Repeated failure loop is also blocked with structured evidence
  const failVerdict = await guardCognitiveDecision({
    db: dbA,
    decision: { want: 'Fix broken physics', steps: [{ tool: 'program', subject: 'water physics', doing: 'debug' }] },
    recentFailures: [
      { want: 'Fix broken physics', error: 'ReferenceError', steps: [{ tool: 'program', subject: 'water physics', doing: 'debug' }] },
      { want: 'Fix broken physics', error: 'ReferenceError', steps: [{ tool: 'program', subject: 'water physics', doing: 'debug' }] },
    ],
    slot: 21,
  });
  assert.equal(failVerdict.blocked, true);
  assert.equal(failVerdict.reason, 'failure_loop');
  const logged = await recentStagnation(dbA, 5);
  assert.ok(logged.some(item => item.dimension === 'failure_loop' && item.slot === 21));
});

test('open thread continuity & sleep hook persist across multiple simulated ticks', async () => {
  await recordMemory(dbB, {
    id: 'proc-1', memoryType: 'procedural', tier: 'long_term',
    text: 'Use fixed timestep accumulator for 2D physics stability',
    tags: ['physics', 'simulation'], salience: 2.0, createdSlot: 1,
  });

  const tick1 = await runCognitiveCycle({
    db: dbB,
    slot: 50,
    usedNeurons: 200,
    resident: {
      slot: 50, location: 'workshop', energy: 85, hydration: 80, fullness: 80,
      ricky: { fullness: 85, water: 85 },
      experience: { action: 'work' },
      life: { mood: { kind: 'curious' }, direction: { want: 'Build physics sandbox', steps: [{ tool: 'program' }], results: [] }, lesson: { at: 50, topic: 'Physics timestep' } },
    },
  });
  assert.ok(tick1.workingContext.activeThreads.some(t => t.title === 'Build physics sandbox'));
  assert.ok(tick1.workingContext.relevantMemories.some(m => m.id === 'proc-1'));

  // Transition to sleep records PR 2 sleep hook cleanly
  const tickSleep = await runCognitiveCycle({
    db: dbB,
    slot: 51,
    usedNeurons: 200,
    resident: {
      slot: 51, location: 'home', energy: 22, hydration: 75, fullness: 75,
      ricky: { fullness: 80, water: 80 },
      experience: { action: 'sleep' },
      life: { mood: { kind: 'tired' }, direction: { want: 'Build physics sandbox', steps: [{ tool: 'program' }], results: [] } },
    },
  });
  assert.ok(tickSleep.delta.triggers.includes('sleep_start'));
  assert.equal(tickSleep.state.lastSleepSlot, 51);
  const sleepRow = await dbB.prepare('SELECT * FROM cognitive_sleep_log WHERE slot = 51').first();
  assert.equal(sleepRow.status, 'pending_consolidation');
});
