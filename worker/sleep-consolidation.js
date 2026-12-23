// PR 2: Real Sleep & Reflection Consolidation.
// Runs during sleep transitions, respecting the 8,500 neurons/day hard cap and qualityReserve
// (70B quality -> 8B fast -> deterministic lightweight pass so sleep NEVER crashes).
// Consolidates episodic memories (promotion, revises_id merging, half-life decay, finite caps),
// parks stale threads into waiting_room (0 load), evaluates guarded character-sheet updates,
// and writes an auditable record to sleep_consolidation_runs and cognitive_sleep_log.

import { availability, dailyNeuronsUsed, neuronsFor, routeTier, runModel, structuredValue } from './ai.js';
import { applyCharacterUpdate, CHARACTER_CATEGORIES, decayCharacterTraits, ensureCharacterTables } from './character-sheet.js';
import {
  ensureCognitionTables,
  listThreads,
  recentStagnation,
  recordSleepHook,
} from './cognition-store.js';
import { operator } from './operator.js';

export const MEMORY_CAPS = Object.freeze({
  longTerm: 48,
  working: 24,
  minSalienceKeep: 0.2,
});

function stemOverlap(a, b) {
  const words = text => new Set(String(text ?? '').toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').split(/\s+/).filter(w => w.length >= 4));
  const sa = words(a), sb = words(b);
  if (!sa.size || !sb.size) return 0;
  let inter = 0;
  for (const w of sa) if (sb.has(w)) inter++;
  return inter / Math.min(sa.size, sb.size);
}

const sleepSchema = () => ({
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'proposals'],
  properties: {
    summary: { type: 'string', maxLength: 160 },
    proposals: {
      type: 'array',
      maxItems: 3,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['category', 'text', 'confidence', 'evidenceIds'],
        properties: {
          id: { type: 'string', maxLength: 64 },
          category: { type: 'string', enum: [...CHARACTER_CATEGORIES] },
          text: { type: 'string', maxLength: 140 },
          confidence: { type: 'number', minimum: 0.1, maximum: 1.0 },
          evidenceIds: { type: 'array', minItems: 1, maxItems: 5, items: { type: 'string', maxLength: 64 } },
          note: { type: 'string', maxLength: 100 },
        },
      },
    },
  },
});

// Deterministic reflection proposals derived strictly from verified episode/stagnation patterns (0 neurons).
function deterministicProposals(episodes, stagnation) {
  const proposals = [];
  const failureEps = episodes.filter(e => e.tags.includes('failure') || /failed/i.test(e.text));
  if (failureEps.length >= 2) {
    proposals.push({
      id: 'self-belief-debug-patience',
      category: 'beliefs',
      text: 'Repeated failures mean the approach needs changing rather than retrying the same step',
      confidence: 0.72,
      evidenceIds: failureEps.slice(0, 3).map(e => e.id),
      note: 'Derived from repeated failure episodes',
    });
  }
  const studyEps = episodes.filter(e => e.memoryType === 'semantic' || e.tags.includes('study'));
  if (studyEps.length >= 2) {
    proposals.push({
      id: 'self-interest-applied-study',
      category: 'interests',
      text: `Drawn toward digging deeper into ${studyEps[0].text.replace(/^Studied\s+/i, '').slice(0, 60)}`,
      confidence: 0.68,
      evidenceIds: studyEps.slice(0, 3).map(e => e.id),
      note: 'Derived from multiple study sessions',
    });
  }
  if (stagnation.length >= 2 && episodes.length >= 2) {
    proposals.push({
      id: 'self-fear-looping',
      category: 'fears',
      text: 'Getting stuck repeating the same unoriginal routine without noticing',
      confidence: 0.65,
      evidenceIds: episodes.slice(0, 2).map(e => e.id),
      note: 'Derived from stagnation alerts',
    });
  }
  return proposals;
}

export async function runSleepConsolidation({
  db,
  env = null,
  slot = 0,
  nowMs = Date.now(),
  usedNeurons = null,
  proposedTraits = null, // Optional explicit proposals for testing or caller injection
} = {}) {
  await ensureCognitionTables(db);
  await ensureCharacterTables(db);

  // 1. Load unconsolidated working episodes, existing long-term memories, stagnation, and active threads
  const rawMemories = (await db.prepare('SELECT * FROM cognitive_memories ORDER BY created_slot DESC LIMIT 120').all()).results ?? [];
  const memories = rawMemories.map(row => ({
    id: row.id,
    memoryType: row.memory_type,
    tier: row.tier,
    text: row.text,
    tags: (() => { try { return JSON.parse(row.tags_json || '[]'); } catch { return []; } })(),
    salience: Number(row.salience ?? 1),
    halfLifeDays: Math.max(1, Number(row.half_life_days ?? 21)),
    recalledCount: Number(row.recalled_count ?? 0),
    revisesId: row.revises_id ?? null,
    consolidated: Boolean(row.consolidated),
    createdSlot: Number(row.created_slot ?? 0),
    lastRecalledSlot: Number(row.last_recalled_slot ?? 0),
  }));

  const episodes = memories.filter(m => !m.consolidated);
  const longTerm = memories.filter(m => m.tier === 'long_term');
  const validEvidenceIds = new Set(memories.map(m => m.id));
  const stagnation = await recentStagnation(db, 8);

  // 2. Memory consolidation: promote salient episodes & merge revisions (revises_id)
  let promoted = 0;
  let merged = 0;
  for (const ep of episodes) {
    // Check explicit revises_id or high stem overlap with an existing long-term memory
    const target = (ep.revisesId && longTerm.find(lt => lt.id === ep.revisesId)) ||
      longTerm.find(lt => lt.id !== ep.id && stemOverlap(lt.text, ep.text) >= 0.65);

    if (target) {
      const boosted = Math.round(Math.min(5, Math.max(target.salience, ep.salience) + 0.35) * 100) / 100;
      await db.prepare(
        "UPDATE cognitive_memories SET text = ?, salience = ?, recalled_count = recalled_count + 1, revises_id = ?, consolidated = 1, last_recalled_slot = ? WHERE id = ?"
      ).bind(ep.text, boosted, target.id, slot, target.id).run();
      await db.prepare('DELETE FROM cognitive_memories WHERE id = ?').bind(ep.id).run();
      merged++;
    } else if (ep.salience >= 1.35 || ep.memoryType === 'procedural') {
      const nextType = ep.tags.includes('failure') ? 'procedural' : ep.memoryType === 'episodic' ? 'semantic' : ep.memoryType;
      await db.prepare(
        "UPDATE cognitive_memories SET tier = 'long_term', memory_type = ?, consolidated = 1 WHERE id = ?"
      ).bind(nextType, ep.id).run();
      promoted++;
    } else {
      await db.prepare('UPDATE cognitive_memories SET consolidated = 1 WHERE id = ?').bind(ep.id).run();
    }
  }

  // 3. Half-life decay & finite competitive caps
  let decayed = 0;
  const afterMerge = (await db.prepare('SELECT * FROM cognitive_memories ORDER BY salience DESC, created_slot DESC').all()).results ?? [];
  for (const row of afterMerge) {
    const lastActivitySlot = Math.max(Number(row.created_slot ?? 0), Number(row.last_recalled_slot ?? 0));
    const ageDays = Math.max(0, (slot - lastActivitySlot) / 144);
    if (ageDays >= 1) {
      const halfLife = Math.max(1, Number(row.half_life_days ?? 21));
      const newSalience = Math.round(Number(row.salience ?? 1) * Math.pow(0.5, ageDays / halfLife) * 1000) / 1000;
      if (newSalience < MEMORY_CAPS.minSalienceKeep) {
        await db.prepare('DELETE FROM cognitive_memories WHERE id = ?').bind(row.id).run();
        decayed++;
      } else if (newSalience !== Number(row.salience)) {
        await db.prepare('UPDATE cognitive_memories SET salience = ? WHERE id = ?').bind(newSalience, row.id).run();
        decayed++;
      }
    }
  }
  // Enforce finite competitive section caps
  for (const [tier, capLimit] of [['long_term', MEMORY_CAPS.longTerm], ['working', MEMORY_CAPS.working]]) {
    const over = (await db.prepare(
      'SELECT id FROM cognitive_memories WHERE tier = ? ORDER BY salience DESC, recalled_count DESC, created_slot DESC LIMIT -1 OFFSET ?'
    ).bind(tier, capLimit).all()).results ?? [];
    for (const row of over) {
      await db.prepare('DELETE FROM cognitive_memories WHERE id = ?').bind(row.id).run();
      decayed++;
    }
  }

  // 4. Park stale low-priority active threads into waiting_room (0 attention load)
  const activeThreads = await listThreads(db, { statuses: ['active'], limit: 24 });
  let threadsParked = 0;
  for (const thread of activeThreads) {
    if (slot - thread.updatedSlot >= 18 && thread.priority <= 1.2) {
      await db.prepare("UPDATE cognitive_threads SET status = 'waiting_room', updated_slot = ? WHERE id = ?")
        .bind(slot, thread.id).run();
      threadsParked++;
    }
  }

  // 5. Budget-aware reflection model selection (70B quality -> 8B fast -> deterministic 0-neuron fallback)
  const actualUsed = Number.isFinite(usedNeurons) ? usedNeurons : await dailyNeuronsUsed(db);
  const route = routeTier({
    delta: { hasChange: episodes.length > 0 || stagnation.length > 0, salience: 0.85, triggers: ['sleep_wake'] },
    usedNeurons: actualUsed,
  });

  let tier = 'deterministic';
  let neuronsSpent = 0;
  let summary = `Reviewed ${episodes.length} episodes, promoted ${promoted}, merged ${merged}, decayed ${decayed}.`;
  let candidates = Array.isArray(proposedTraits) ? proposedTraits : [];

  if (!candidates.length && env && availability(env) === 'ready' && route.tier !== 'skip' && episodes.length > 0) {
    try {
      const prompt = JSON.stringify({
        instruction: 'You are Rocky reflecting during sleep. Summarize what you learned today and optionally propose up to 3 character-sheet trait or belief updates strictly backed by the provided episode IDs. Never invent evidence IDs.',
        episodes: episodes.slice(0, 8).map(e => ({ id: e.id, type: e.memoryType, text: e.text.slice(0, 110) })),
        stagnation: stagnation.slice(0, 3).map(s => ({ dim: s.dimension, sig: s.signature, count: s.repeatCount })),
      });
      const result = await runModel(env.AI, prompt, sleepSchema(), {
        model: route.model,
        temperature: 0.4,
        maxTokens: Math.min(200, operator.maxTokens),
      });
      neuronsSpent = neuronsFor(result?.usage, route.model) ?? route.reservation;
      tier = route.tier;
      const parsed = structuredValue(result);
      if (parsed?.summary) summary = String(parsed.summary).slice(0, 180);
      if (Array.isArray(parsed?.proposals)) candidates = parsed.proposals;
    } catch {
      tier = 'deterministic';
      candidates = deterministicProposals(episodes, stagnation);
    }
  } else if (!candidates.length) {
    candidates = deterministicProposals(episodes, stagnation);
  }

  // 6. Apply candidate trait/belief updates through all 5 drift guards + decay stale self-developed traits
  const applied = [];
  const rejected = [];
  let beliefsUpdated = 0;
  for (const proposal of candidates.slice(0, 4)) {
    const outcome = await applyCharacterUpdate(db, proposal, { slot, nowMs, validEvidenceIds });
    if (outcome.applied) {
      applied.push(outcome);
      if (proposal.category === 'beliefs') beliefsUpdated++;
    } else {
      rejected.push({ id: outcome.traitId ?? proposal.id ?? 'unknown', category: proposal.category, reason: outcome.reason });
    }
  }
  await decayCharacterTraits(db, { slot, nowMs });

  // 7. Write auditable consolidation run to sleep_consolidation_runs & cognitive_sleep_log
  const reviewedIds = episodes.slice(0, 20).map(e => e.id);
  await db.prepare(`
    INSERT OR REPLACE INTO sleep_consolidation_runs (
      slot, tier, neurons_used, episodes_reviewed, memories_promoted, memories_merged,
      memories_decayed, beliefs_updated, threads_parked,
      traits_applied_json, traits_rejected_json, evidence_ids_json, summary
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    slot, tier, neuronsSpent, episodes.length, promoted, merged, decayed,
    beliefsUpdated, threadsParked,
    JSON.stringify(applied), JSON.stringify(rejected), JSON.stringify(reviewedIds), summary
  ).run();

  await recordSleepHook(db, {
    slot,
    status: `consolidated:${tier}`,
    episodesCount: episodes.length,
    notes: summary,
  });

  return {
    slot,
    tier,
    neuronsUsed: neuronsSpent,
    episodesReviewed: episodes.length,
    memoriesPromoted: promoted,
    memoriesMerged: merged,
    memoriesDecayed: decayed,
    beliefsUpdated,
    threadsParked,
    applied,
    rejected,
    summary,
  };
}
