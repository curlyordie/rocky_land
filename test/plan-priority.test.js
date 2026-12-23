import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lifeState } from '../worker/life.js';
import { beginning, planResident } from '../worker/resident.js';
import { readDirection } from '../worker/self-direction.js';
import { SLOT_MS } from '../worker/simulation.js';

const slot = Date.parse('2026-12-23T09:00:00Z') / SLOT_MS;
const options = { autonomous: true, selfDirected: true };

// Needs decay by one visit before the checks run (fullness -4, hydration -5, Ricky fullness -3).
function previous({ steps = true, ...needs } = {}) {
  const life = lifeState(null, slot - 1);
  if (steps) life.direction = readDirection({ want: 'Make a garden sculpture', why: 'I want to see it take shape.',
    steps: [{ tool: 'sketch', doing: 'Sketch the garden sculpture' }] }, slot - 1);
  return { ...beginning, slot: slot - 1, location: 'garden', energy: 90, hydration: 90, fullness: 90,
    ricky: { fullness: 90, water: 90 }, pantry: { dogFood: 6, treats: 3 }, ...needs, life };
}

test('queued direction steps run ahead of mild hunger and a mildly hungry Ricky', () => {
  const hungry = planResident(previous({ fullness: 38 }), slot, options);
  assert.ok(hungry.state.fullness < 38 && hungry.state.fullness >= 15);
  assert.equal(hungry.free?.directed?.tool, 'sketch');

  const ricky = planResident(previous({ ricky: { fullness: 45, water: 90 } }), slot, options);
  assert.ok(ricky.state.ricky.fullness < 45 && ricky.state.ricky.fullness >= 20);
  assert.equal(ricky.free?.directed?.tool, 'sketch');

  const thirsty = planResident(previous({ hydration: 36 }), slot, options);
  assert.ok(thirsty.state.hydration < 33 && thirsty.state.hydration >= 20);
  assert.equal(thirsty.free?.directed?.tool, 'sketch');
});

test('critical needs and sleep still come before queued direction steps', () => {
  const starving = planResident(previous({ fullness: 17 }), slot, options);
  assert.ok(starving.state.fullness < 15);
  assert.equal(starving.free?.directed, undefined);
  assert.ok(['soup', 'shop'].includes(starving.action));

  const rickyStarving = planResident(previous({ ricky: { fullness: 22, water: 90 } }), slot, options);
  assert.ok(rickyStarving.state.ricky.fullness < 20);
  assert.equal(rickyStarving.free?.directed, undefined);
  assert.equal(rickyStarving.action, 'feed');

  const dehydrated = planResident(previous({ hydration: 24 }), slot, options);
  assert.ok(dehydrated.state.hydration < 20);
  assert.equal(dehydrated.action, 'water');

  const tired = planResident(previous({ energy: 36, fullness: 38 }), slot, options);
  assert.ok(tired.state.energy < 35);
  assert.equal(tired.action, 'sleep');
});

test('without queued steps the mild-needs order is unchanged', () => {
  assert.ok(['soup', 'burger', 'shop'].includes(planResident(previous({ steps: false, fullness: 38 }), slot, options).action));
  assert.equal(planResident(previous({ steps: false, ricky: { fullness: 45, water: 90 } }), slot, options).action, 'feed');
  assert.equal(planResident(previous({ steps: false, hydration: 36 }), slot, options).action, 'water');
  // A finished direction with no steps left does not jump the queue either.
  const done = previous({ fullness: 38 });
  done.life.direction = { ...done.life.direction, steps: [] };
  assert.ok(['soup', 'burger', 'shop'].includes(planResident(done, slot, options).action));
});

test('a queued step that cannot run right now falls back to the mild-needs checks', () => {
  const cooling = previous({ fullness: 38 });
  cooling.life.direction = readDirection({ want: 'Make a print game', why: 'I want new rules.',
    steps: [{ tool: 'prototype', doing: 'Making a second version', subject: 'Print trial' }] }, slot - 1);
  cooling.life.lastWorkshop = slot - 2;
  const plan = planResident(cooling, slot, options);
  assert.equal(plan.free?.directed, undefined);
  assert.ok(['soup', 'burger', 'shop'].includes(plan.action));
});
