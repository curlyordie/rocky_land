import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cityBlocks, pathBetween, walkable } from '../src/navigation.js';
import { cityLocation, district, kennel, landmarks, lessonAt } from '../src/world-config.js';

test('every city door is reachable without crossing a building', () => {
  const starts = [district.spawn, ...Object.values(landmarks).map(place => place.stop)];
  for (const start of starts) for (const { stop } of Object.values(landmarks)) {
    const route = pathBetween(start, stop);
    assert.deepEqual(route.at(-1), stop);
    let [x, z] = start;
    for (const [endX,endZ] of route) {
      for (let t=0;t<=1;t+=.02) {
        assert.ok(walkable([x+(endX-x)*t,z+(endZ-z)*t],district.bounds,cityBlocks), 'route crossed a building');
      }
      [x,z] = [endX,endZ];
    }
  }
  assert.deepEqual(pathBetween(district.spawn,landmarks.relay.center), []);
  assert.deepEqual(pathBetween(district.spawn,kennel.visit).at(-1), kennel.visit, 'visitors can walk up to Ricky’s kennel');
  assert.ok(!walkable(kennel.center,district.bounds,cityBlocks), 'the kennel is solid');
});

test('each venue offers distinct lessons and historical locations are readable', () => {
  const notes = Object.keys(landmarks).map(location => lessonAt(location, 10)?.note);
  assert.ok(notes.every(Boolean));
  assert.equal(new Set(notes).size, notes.length);
  assert.equal(cityLocation('cabin'), 'relay');
  assert.equal(cityLocation('unknown'), null);
  assert.equal(lessonAt('cabin', 10), null);
});
