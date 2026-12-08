import test from 'node:test';
import assert from 'node:assert/strict';
import { lookFrom, tierFor } from '../src/look.js';

test('the storybook look is the default and ?look=v1 falls back to the old look', () => {
  assert.equal(lookFrom('').v2, true);
  assert.equal(lookFrom('?time=21:00').v2, true);
  assert.equal(lookFrom('?look=v2').v2, true);
  assert.equal(lookFrom('?look=v1').v2, false);
});

test('the quality tier follows the device unless forced', () => {
  assert.equal(tierFor({}), 'high');
  assert.equal(tierFor({ coarsePointer: true }), 'low');
  assert.equal(tierFor({ deviceMemory: 2 }), 'low');
  assert.equal(tierFor({ forcedTier: 'high', coarsePointer: true }), 'high');
  assert.equal(lookFrom('?tier=low').forcedTier, 'low');
  assert.equal(lookFrom('?tier=ultra').forcedTier, null);
});
