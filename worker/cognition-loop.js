// Event-driven cognitive cycle orchestrator (PR 1).
// Separates deterministic 0-neuron physical ticks from meaningful cognitive wakes,
// maintains continuity across inference calls via D1 cognitive tables, and feeds
// stagnation evidence + resurfaced waiting-room threads into DELTA packets.

import { dailyNeuronsUsed, routeTier } from './ai.js';
import { compactCharacterContext } from './character-sheet.js';
import { runSleepConsolidation } from './sleep-consolidation.js';
import { detectUnappliedResearch } from './skill-loop.js';
import { listCreativeProjects } from './creative-store.js';
import { buildDelta, snapshotWorld } from './cognition-delta.js';
import { validateDecision } from './cognition-guard.js';
import {
  activeAttentionLoad,
  clampAxis,
  computeAttentionCapacity,
  ensureCognitionTables,
  listThreads,
  loadCognitiveState,
  queryRelevantMemories,
  recentStagnation,
  recordMemory,
  recordSleepHook,
  recordStagnation,
  resurfaceWaitingThreads,
  saveCognitiveState,
  upsertThread,
} from './cognition-store.js';

function energyAxisFromResident(resident) {
  const pct = Number.isFinite(resident?.energy) ? resident.energy : 80;
  return clampAxis((pct / 50) - 1);
}

function keywordsFrom(snapshot, delta) {
  const raw = [
    snapshot.location,
    snapshot.action,
    snapshot.activeDirectionWant,
    snapshot.lastLessonTopic,
    snapshot.creationTitle,
    delta?.changes?.failure,
  ].filter(Boolean).join(' ');
  return [...new Set(raw.toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').split(/\s+/).filter(w => w.length >= 3))];
}

export async function runCognitiveCycle({
  db,
  env = null,
  resident,
  slot,
  visitor = null,
  creation = null,
  usedNeurons = null,
  scheduledCap = undefined,
} = {}) {
  await ensureCognitionTables(db);
  const prevState = await loadCognitiveState(db);
  const currentSnapshot = snapshotWorld(resident, { slot, visitor, creation });
  const energyAxis = energyAxisFromResident(resident);
  const attentionCapacity = computeAttentionCapacity(energyAxis);
  const stagnationHistory = await recentStagnation(db, 6);

  // Build preliminary DELTA to check resurfacing triggers
  const prelimDelta = buildDelta(prevState.lastSnapshot, currentSnapshot, {
    slot,
    lastWakeSlot: prevState.lastWakeSlot,
    stagnation: stagnationHistory,
  });

  const keywords = keywordsFrom(currentSnapshot, prelimDelta);
  const resurfaced = await resurfaceWaitingThreads(db, {
    slot,
    delta: prelimDelta,
    keywords,
    attentionCapacity,
  });

  const delta = resurfaced.length
    ? buildDelta(prevState.lastSnapshot, currentSnapshot, {
        slot,
        lastWakeSlot: prevState.lastWakeSlot,
        stagnation: stagnationHistory,
        resurfacedThreads: resurfaced,
      })
    : prelimDelta;

  // Run real sleep & reflection consolidation on sleep transition (budget-aware, never crashes sleep)
  let lastSleepSlot = prevState.lastSleepSlot;
  let sleepReport = null;
  if (delta.triggers.includes('sleep_start')) {
    lastSleepSlot = slot;
    sleepReport = await runSleepConsolidation({
      db,
      env,
      slot,
      usedNeurons,
    }).catch(async () => {
      await recordSleepHook(db, { slot, status: 'fallback_recorded', episodesCount: prevState.workingMemory.length, notes: 'Sleep consolidation skipped safely.' });
      return null;
    });
  }

  // Record salient episodic event in working memory when something real happened
  if (delta.triggers.includes('action_failed') && delta.changes.failure) {
    await recordMemory(db, {
      id: `ep-fail-${slot}`,
      memoryType: 'episodic',
      tier: 'working',
      text: `Failed attempt: ${delta.changes.failure}`,
      tags: ['failure', currentSnapshot.action],
      salience: 1.6 + Math.max(0, energyAxis * 0.4),
      createdSlot: slot,
      sourceRef: `slot:${slot}`,
    });
  } else if (delta.triggers.includes('new_study') && delta.changes.study) {
    await recordMemory(db, {
      id: `sem-study-${slot}`,
      memoryType: 'semantic',
      tier: 'working',
      text: `Studied ${delta.changes.study}`,
      tags: ['study', ...keywords.slice(0, 4)],
      salience: 1.3,
      createdSlot: slot,
      sourceRef: `slot:${slot}`,
    });
  }

  // Sync active direction into cognitive_threads for continuity across inference calls
  if (currentSnapshot.activeDirectionWant) {
    await upsertThread(db, {
      id: `dir-${currentSnapshot.activeDirectionWant.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}`,
      kind: 'intention',
      status: currentSnapshot.remainingSteps > 0 ? 'active' : 'completed',
      title: currentSnapshot.activeDirectionWant,
      detail: currentSnapshot.lastResultText ?? '',
      priority: 1.5,
      attentionCost: 1.0,
      createdSlot: slot,
      updatedSlot: slot,
    }, { attentionCapacity });
  }

  const activeThreads = await listThreads(db, { statuses: ['active'], limit: 12 });
  const attentionUsed = activeAttentionLoad(activeThreads);
  const [relevantMemories, characterSheet, unappliedResearch, creativeProjects] = await Promise.all([
    queryRelevantMemories(db, { keywords, limit: 6 }),
    compactCharacterContext(db).catch(() => null),
    detectUnappliedResearch(db,{applications:resident.life?.practice}).catch(() => ({ triggered: false, unappliedCount: 0, topics: [] })),
    listCreativeProjects(db, { limit: 6 }).catch(() => []),
  ]);

  const actualUsed = Number.isFinite(usedNeurons) ? usedNeurons : await dailyNeuronsUsed(db);
  const route = routeTier({
    delta,
    usedNeurons: actualUsed,
    ...(Number.isFinite(scheduledCap) ? { scheduledCap } : {}),
  });

  // Gentle mood drift toward baseline when steady; stronger changes come from guard/events
  const mood = clampAxis(prevState.mood * 0.96 + (delta.triggers.includes('action_failed') ? -0.06 : 0.01));
  const workingMemory = [
    ...prevState.workingMemory.slice(-6),
    ...(delta.hasChange ? [{ slot, triggers: delta.triggers, action: currentSnapshot.action, location: currentSnapshot.location }] : []),
  ].slice(-8);

  const nextState = {
    slot,
    mood,
    energy: energyAxis,
    attentionCapacity,
    attentionUsed,
    workingMemory,
    lastSnapshot: currentSnapshot,
    lastDelta: delta,
    lastWakeSlot: route.tier === 'skip' ? prevState.lastWakeSlot : slot,
    lastWakeTier: route.tier,
    nextWakeTrigger: delta.triggers[0] ?? null,
    lastSleepSlot,
  };
  await saveCognitiveState(db, nextState);

  return {
    state: nextState,
    delta,
    route,
    resurfaced,
    sleepReport,
    workingContext: {
      activeThreads,
      relevantMemories,
      stagnationEvidence: delta.stagnationEvidence,
      characterSheet,
      unappliedResearch,
      creativeProjects,
    },
  };
}

// Post-THINK validation helper: validates a candidate decision against recent history & failures,
// applies diminishing mood reward, and logs stagnation evidence to D1.
export async function guardCognitiveDecision({
  db,
  decision,
  recentDecisions = [],
  recentFailures = [],
  cooldowns = {},
  slot = 0,
} = {}) {
  const verdict = validateDecision({ decision, recentDecisions, recentFailures, cooldowns, slot });
  if (db) {
    const state = await loadCognitiveState(db);
    if (verdict.moodDelta !== 0) {
      await saveCognitiveState(db, { ...state, mood: clampAxis(state.mood + verdict.moodDelta) });
    }
    if (verdict.stagnationEvidence) {
      await recordStagnation(db, verdict.stagnationEvidence);
    }
  }
  return verdict;
}
