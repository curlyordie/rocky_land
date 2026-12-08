import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cityBlocks, cityLayout, pathBetween, walkable } from '../src/navigation.js';
import { cityLocation, district, homeInterior, kennel, landmarks, lessonAt } from '../src/world-config.js';
import { advanceBedtime, routeIntoHouse, routeToKennel } from '../src/bedtime.js';

test('every city destination is reachable on foot', () => {
  const starts = [district.spawn, ...Object.values(landmarks).map(place => place.stop)];
  for (const start of starts) for (const { stop } of Object.values(landmarks)) {
    const route = pathBetween(start, stop);
    assert.deepEqual(route.at(-1), stop);
    let [x, z] = start;
    for (const [endX,endZ] of route) {
      for (let t=0;t<=1;t+=.02) {
        assert.ok(walkable([x+(endX-x)*t,z+(endZ-z)*t],cityLayout().bounds,cityBlocks), 'route passed through a wall or water');
      }
      [x,z] = [endX,endZ];
    }
  }
  assert.deepEqual(pathBetween(district.spawn,landmarks.relay.center), []);
  assert.deepEqual(pathBetween(district.spawn,kennel.visit).at(-1), kennel.visit, 'visitors can walk up to Ricky’s kennel');
  assert.ok(!walkable(landmarks.lake.center,cityLayout().bounds,cityBlocks),'visitors cannot walk into the lake');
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

test('Rocky’s House is enterable and the bedtime walk is a real path', () => {
  assert.notEqual(landmarks.home.enter, false);
  assert.ok(walkable(landmarks.home.visit, district.bounds, cityBlocks));
  assert.deepEqual(pathBetween(landmarks.market.stop, kennel.visit).at(-1), kennel.visit);
  assert.deepEqual(pathBetween(landmarks.university.stop, kennel.visit).at(-1), kennel.visit);
  assert.deepEqual(routeToKennel(landmarks.market.stop).at(-1), kennel.visit);
  assert.ok(routeIntoHouse(kennel.visit).length, 'from the kennel he can step to the door');
  assert.ok(homeInterior.bounds && homeInterior.bed && homeInterior.spawn);
  const phases = [];
  let phase = 'awake';
  phase = advanceBedtime(phase, { sleepy: true, arrived: false });
  phases.push(phase);
  phase = advanceBedtime(phase, { sleepy: true, arrived: true });
  phases.push(phase);
  phase = advanceBedtime(phase, { sleepy: true, arrived: true, settled: true });
  phases.push(phase);
  phase = advanceBedtime(phase, { sleepy: true, arrived: true });
  phases.push(phase);
  assert.deepEqual(phases, ['toKennel', 'tuckingIn', 'entering', 'inside']);
  assert.equal(advanceBedtime('awake', { sleepy: true, alreadyAsleep: true }), 'inside', 'visitors arriving at night find him already in bed');
  assert.equal(advanceBedtime('inside', { sleepy: false }), 'waking');
  assert.equal(advanceBedtime('waking', { sleepy: false, arrived: true }), 'collecting');
  assert.equal(advanceBedtime('collecting', { sleepy: false, waited: 2 }), 'awake');
});
