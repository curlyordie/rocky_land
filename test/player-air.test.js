import test from 'node:test';
import assert from 'node:assert/strict';
import { playerAir, pressJump, stepAir } from '../src/player-air.js';

test('one Space tap jumps, and two outdoors toggle sustained flight and landing', () => {
  const air = playerAir();
  assert.equal(pressJump(air, 0, true), false);
  stepAir(air, .1);
  assert.ok(air.height > 0);
  for (let i = 0; i < 10; i++) stepAir(air, .1);
  assert.equal(air.height, 0);

  pressJump(air, 1000, true);
  assert.equal(pressJump(air, 1150, true), true);
  assert.equal(air.flying, true);
  for (let i = 0; i < 15; i++) stepAir(air, .1);
  assert.equal(air.height, 8);
  stepAir(air, .25, 1);
  assert.equal(air.height, 10);
  stepAir(air, .5, -1);
  assert.equal(air.height, 8);

  assert.equal(pressJump(air, 4000, true), false);
  assert.equal(pressJump(air, 4150, true), true);
  assert.equal(air.flying, false);
  for (let i = 0; i < 15; i++) stepAir(air, .1);
  assert.equal(air.height, 0);
});

test('indoor and slow double taps do not start flying', () => {
  const air = playerAir();
  pressJump(air, 0, false);
  assert.equal(pressJump(air, 135, false), false);
  pressJump(air, 1000, true);
  assert.equal(pressJump(air, 1400, true), false);
  assert.equal(air.flying, false);
});
