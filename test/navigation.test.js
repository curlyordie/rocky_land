import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cityBlocks, cityLayout, pathBetween, walkable } from '../src/navigation.js';
import { cityLocation, district, frontDoor, homeInterior, kennel, landmarks, lessonAt } from '../src/world-config.js';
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

test('the gallery door has a straight approach from Wall Square', () => {
  const gallery=landmarks.gallery;
  assert.deepEqual(pathBetween([0,gallery.center[1]],gallery.stop),[gallery.stop]);
  assert.deepEqual(frontDoor(gallery),[gallery.center[0]+gallery.size[0]/2+.25,gallery.center[1]]);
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

test('walks cross water only on bridges and the pier, and never climb a cliff', async () => {
  const { inWater, onDeck, surfaceAt } = await import('../src/world-map.js');
  const pairs = [[landmarks.home.stop, landmarks.lookout.stop], [landmarks.home.stop, landmarks.lake.stop],
    [landmarks.diner.stop, landmarks.lookout.stop], [landmarks.wall.stop, landmarks.lake.stop], [district.spawn, [36, 28]]];
  for (const [from, to] of pairs) {
    const route = pathBetween(from, to);
    assert.ok(route.length, `route ${from} -> ${to}`);
    let [x, z] = from;
    for (const [nx, nz] of route) {
      const steps = Math.ceil(Math.hypot(nx - x, nz - z) / .2);
      for (let i = 1; i <= steps; i++) {
        const px = x + (nx - x) * i / steps, pz = z + (nz - z) * i / steps;
        assert.ok(!inWater([px, pz]) || onDeck([px, pz]), `dry at ${px.toFixed(1)},${pz.toFixed(1)}`);
        const rise = Math.abs(surfaceAt(px, pz) - surfaceAt(px - (nx - x) / steps, pz - (nz - z) / steps));
        assert.ok(rise < .3, `gentle at ${px.toFixed(1)},${pz.toFixed(1)} (${rise.toFixed(2)})`);
      }
      [x, z] = [nx, nz];
    }
  }
});

test('the lookout bench sits up the hill, with a view and a walkable stop', async () => {
  const { heightAt, lookout } = await import('../src/world-map.js');
  assert.ok(heightAt(...lookout.bench) > 5);
  assert.ok(walkable(landmarks.lookout.stop, cityLayout().bounds, cityBlocks));
});
