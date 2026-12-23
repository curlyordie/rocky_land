// Change-only DELTA observation builder.
// Compares the current physical/world snapshot against the last observed snapshot so
// Rocky's mind wakes on real events and surprises rather than flat static polling.

const NEED_THRESHOLDS = {
  energyLow: 30,
  hydrationLow: 35,
  fullnessLow: 35,
  rickyLow: 40,
};

export function snapshotWorld(resident, extra = {}) {
  const ricky = resident?.ricky ?? { fullness: 100, water: 100 };
  const life = resident?.life ?? {};
  const lastResult = life.direction?.results?.at(-1) ?? null;
  return {
    slot: resident?.slot ?? extra.slot ?? 0,
    location: resident?.location ?? 'home',
    action: resident?.experience?.action ?? 'idle',
    asleep: resident?.experience?.action === 'sleep',
    energy: Math.round(resident?.energy ?? 80),
    hydration: Math.round(resident?.hydration ?? 80),
    fullness: Math.round(resident?.fullness ?? 80),
    rickyFullness: Math.round(ricky.fullness ?? 80),
    rickyWater: Math.round(ricky.water ?? 85),
    moodKind: life.mood?.kind ?? 'steady',
    activeDirectionWant: life.direction?.want ?? null,
    remainingSteps: life.direction?.steps?.length ?? 0,
    lastResultStatus: lastResult?.status ?? null,
    lastResultText: lastResult?.text ? String(lastResult.text).slice(0, 100) : null,
    lastLessonAt: life.lesson?.at ?? 0,
    lastLessonTopic: life.lesson?.topic ?? null,
    visitorPresent: Boolean(extra.visitor),
    creationTitle: extra.creation?.title ?? null,
  };
}

export function buildDelta(previous, current, {
  slot = current?.slot ?? 0,
  lastWakeSlot = 0,
  idleCuriosityGap = 8,
  stagnation = [],
  resurfacedThreads = [],
} = {}) {
  const triggers = [];
  const changes = {};
  let salience = 0;

  if (!previous) {
    triggers.push('bootstrap');
    changes.initial = true;
    salience = Math.max(salience, 0.5);
  } else {
    // Sleep / wake transitions
    if (previous.asleep !== current.asleep) {
      triggers.push(current.asleep ? 'sleep_start' : 'sleep_wake');
      changes.asleep = { from: previous.asleep, to: current.asleep };
      salience = Math.max(salience, 0.85);
    }

    // Threshold crossings on physical needs (ignore gradual drift while above threshold)
    const crossed = [];
    if (previous.energy >= NEED_THRESHOLDS.energyLow && current.energy < NEED_THRESHOLDS.energyLow) crossed.push('energy_low');
    if (previous.hydration >= NEED_THRESHOLDS.hydrationLow && current.hydration < NEED_THRESHOLDS.hydrationLow) crossed.push('hydration_low');
    if (previous.fullness >= NEED_THRESHOLDS.fullnessLow && current.fullness < NEED_THRESHOLDS.fullnessLow) crossed.push('fullness_low');
    if (previous.rickyFullness >= NEED_THRESHOLDS.rickyLow && current.rickyFullness < NEED_THRESHOLDS.rickyLow) crossed.push('ricky_hungry');
    if (previous.rickyWater >= NEED_THRESHOLDS.rickyLow && current.rickyWater < NEED_THRESHOLDS.rickyLow) crossed.push('ricky_thirsty');
    if (crossed.length) {
      triggers.push('need_threshold');
      changes.needsCrossed = crossed;
      salience = Math.max(salience, 0.7);
    }

    // Visitor interaction
    if (!previous.visitorPresent && current.visitorPresent) {
      triggers.push('visitor_event');
      changes.visitor = true;
      salience = Math.max(salience, 0.85);
    }

    // Action / project completion or failure
    if (previous.remainingSteps > 0 && current.remainingSteps === 0) {
      triggers.push('action_completed');
      changes.completedDirection = previous.activeDirectionWant;
      salience = Math.max(salience, 0.75);
    }
    if (current.lastResultStatus === 'failed' && previous.lastResultText !== current.lastResultText) {
      triggers.push('action_failed');
      changes.failure = current.lastResultText;
      salience = Math.max(salience, 0.9);
    }

    // New sourced study or creation
    if (current.lastLessonAt && current.lastLessonAt !== previous.lastLessonAt) {
      triggers.push('new_study');
      changes.study = current.lastLessonTopic;
      salience = Math.max(salience, 0.65);
    }
    if (current.creationTitle && current.creationTitle !== previous.creationTitle) {
      triggers.push('creation_finished');
      changes.creation = current.creationTitle;
      salience = Math.max(salience, 0.7);
    }
  }

  // Unsurfaced stagnation evidence
  const activeStagnation = stagnation.filter(item => !item.surfaced && item.repeatCount >= 2);
  if (activeStagnation.length) {
    triggers.push('stagnation_alert');
    changes.stagnation = activeStagnation.slice(0, 2).map(item => ({
      dimension: item.dimension,
      signature: item.signature,
      repeatCount: item.repeatCount,
      similarity: item.similarity,
    }));
    salience = Math.max(salience, 0.9);
  }

  // Resurfaced waiting-room threads
  if (resurfacedThreads.length) {
    triggers.push('thread_resurfaced');
    changes.resurfaced = resurfacedThreads.map(t => ({ id: t.id, title: t.title, kind: t.kind }));
    salience = Math.max(salience, 0.65);
  }

  // Bounded idle curiosity wake (only when awake and idle for >= idleCuriosityGap slots)
  if (!current.asleep && current.remainingSteps === 0 && slot - lastWakeSlot >= idleCuriosityGap && !triggers.length) {
    triggers.push('curiosity_idle');
    changes.idleSlots = slot - lastWakeSlot;
    salience = Math.max(salience, 0.45);
  }

  return {
    slot,
    hasChange: triggers.length > 0,
    salience: Math.round(salience * 100) / 100,
    triggers,
    changes,
    stagnationEvidence: activeStagnation.slice(0, 3),
    resurfacedThreads,
  };
}
