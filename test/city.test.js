import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Miniflare } from 'miniflare';
import { choosePlan, districtInfo, growth, kindForCandidate, maxPlots, nextPlot, openDistricts, placeFor, plotInfo, progressOf } from '../src/rocky-city.js';
import { candidatesFrom, cityLine, cityStep, loadBuildings, publicCity, visitable } from '../worker/city.js';
import { planResident } from '../worker/resident.js';
import { walkable, pathBetween, setCityLayout, cityLayout, footprint } from '../src/navigation.js';
import { landmarks } from '../src/world-config.js';
import { cottages, heightAt, waterDistance } from '../src/world-map.js';

const runtime = new Miniflare({ cf: false, enableDevRegistry: false, telemetry: { enabled: false }, workers: [{ config: {
  name: 'city-tests', compatibilityDate: '2025-11-01',
  manifest: { mainModule: 'index.js', modules: { 'index.js': { type: 'esm', contents: 'export default {fetch(){return new Response()}}' } } },
  env: { CITY: { type: 'd1', id: 'CITY' } } } }] });
after(() => runtime.dispose());

const profile = {
  hobbies: [{ id: 'stargazing', label: 'stargazing', status: 'active', strength: 5, evidence: [{ title: 'Pulsar' }, { title: 'Black hole' }] }],
  interests: [
    { id: 'history', label: 'history', score: 12, sources: 9, share: .3 },
    { id: 'sport', label: 'sport', score: 3, sources: 2, share: .05 }
  ]
};

test('hobbies and strong interests become candidates; weak ones do not', () => {
  const list = candidatesFrom(profile, null);
  assert.deepEqual(list.map(c => c.id), ['stargazing', 'history']);
  assert.equal(kindForCandidate(list[0]), 'observatory');
  assert.equal(kindForCandidate(list[1]), 'museum');
  // Without tracker data, his own taste scores are used.
  assert.deepEqual(candidatesFrom(null, { interests: { music: 15, sport: 2 } }).map(c => c.id), ['music']);
});

test('one building per subject, varied kinds, and a name and reason', () => {
  const candidates = candidatesFrom(profile, null);
  const first = choosePlan({ candidates, buildings: [], slot: 10 });
  assert.equal(first.kind, 'observatory');
  assert.match(first.name, /^The .+ Observatory$/);
  assert.match(first.reason, /hobby/);
  const built = [{ ...first, plot: 0 }];
  const second = choosePlan({ candidates, buildings: built, slot: 11 });
  assert.equal(second.interest, 'history');
  assert.equal(choosePlan({ candidates, buildings: [...built, { ...second, plot: 1 }], slot: 12 }), null);
});

test('plots fill a district before opening the next, all inside their district and off the road', () => {
  assert.equal(maxPlots, 48);
  for (let plot = 0; plot < maxPlots; plot++) {
    const { center, district } = plotInfo(plot);
    const [l, t, r, b] = district.rect;
    assert.ok(center[0] > l && center[0] < r && center[1] > t && center[1] < b, 'plot ' + plot);
    const place = placeFor({ id: plot, plot, kind: 'museum', name: 'The Test Museum', sign: 'TEST', suffix: 'MUSEUM', reason: 'x' });
    const [rl, rt, rr, rb] = district.roadRect;
    const [x, z] = place.center, [w, d] = place.size;
    assert.ok(x + w / 2 < rl || x - w / 2 > rr || z + d / 2 < rt || z - d / 2 > rb, 'building clear of road ' + plot);
  }
  assert.equal(nextPlot([{ plot: 0 }, { plot: 1 }]), 2);
  assert.equal(openDistricts([{ plot: 7 }]).length, 2);
  assert.equal(districtInfo(0).arm, 'east');
  assert.equal(districtInfo(3).arm, 'south');
});

test('every plot sits on level dry ground, clear of landmarks, cottages, water and the other plots', () => {
  const boxes = [...Object.values(landmarks).filter(place => !place.outdoor).map(footprint), ...cottages.map(footprint)];
  const placed = [];
  for (let plot = 0; plot < maxPlots; plot++) {
    const place = placeFor({ id: plot, plot, kind: 'museum', name: 'The Test Museum', sign: 'TEST', suffix: 'MUSEUM', reason: 'x' });
    const box = footprint(place);
    const [l, t, r, b] = box;
    for (const [x, z] of [[l, t], [r, t], [l, b], [r, b], place.center]) {
      assert.ok(Math.abs(heightAt(x, z)) < .05, `plot ${plot} is level at ${x},${z}: ${heightAt(x, z)}`);
      assert.ok(waterDistance([x, z]) > 1, `plot ${plot} is dry`);
    }
    const hit = [...boxes, ...placed].find(([l2, t2, r2, b2]) => l < r2 && r > l2 && t < b2 && b > t2);
    assert.ok(!hit, `plot ${plot} overlaps ${hit}`);
    placed.push(box);
  }
});

test('construction progresses through stages and finishes', () => {
  const b = { started_slot: 100, build_ticks: 40, completed_slot: null };
  assert.deepEqual(progressOf(b, 100), { progress: 0, stage: 0 });
  assert.equal(progressOf(b, 125).stage, 2);
  assert.equal(progressOf(b, 140).stage, 4);
});

test('a visitor and Rocky can walk from the ward into an opened district and up to a new building', () => {
  const building = placeFor({ id: 1, plot: 0, kind: 'museum', name: 'The Test Museum', sign: 'TEST', suffix: 'MUSEUM', reason: 'x' });
  setCityLayout({ districts: openDistricts([{ plot: 0 }]), places: [building] });
  const { bounds, blocks } = cityLayout();
  assert.ok(walkable(building.stop, bounds, blocks));
  assert.ok(!walkable(building.center, bounds, blocks));
  const route = pathBetween([0, 0], building.stop);
  assert.ok(route.length > 0);
  assert.deepEqual(route.at(-1), building.stop);
  // Off the edge of the map, and in the river, are still off limits.
  assert.ok(!walkable([75, 0], bounds, blocks));
  assert.ok(!walkable([31, 12.5], bounds, blocks));
  // Before the building goes up, its plot is just open ground.
  setCityLayout({ districts: [], places: [] });
  assert.ok(walkable(building.center, cityLayout().bounds, cityLayout().blocks));
});

test('ticks plan, break ground (paced) and finish buildings, with no AI', async () => {
  const db = await runtime.getD1Database('CITY');
  assert.deepEqual(await loadBuildings(db, { create: true }), []);
  const resident = { interests: {} };
  let slot = 3000;
  const tick = async (action = 'study') => {
    const buildings = await loadBuildings(db);
    const out = await cityStep(db, { slot, resident, profile, buildings, action });
    if (out.statements.length) await db.batch(out.statements);
    slot++;
    return out.news;
  };
  assert.match((await tick())[0], /^Planning The .+ Observatory/);
  for (let i = 0; i < growth.planTicks - 1; i++) assert.deepEqual(await tick(), []);
  assert.match((await tick())[0], /new district, Eastside/);
  let list = await loadBuildings(db);
  assert.equal(list.length, 1);
  // Only one site at a time: nothing new is planned while it is going up.
  for (let i = 0; i < 10; i++) await tick();
  assert.equal(resident.city.plan, null);
  slot = list[0].started_slot + list[0].build_ticks;
  assert.match((await tick())[0], /^Finished building/);
  list = await loadBuildings(db);
  assert.equal(list[0].completed_slot, slot - 1);
  assert.equal(visitable(list, slot).length, 1);
  const report = publicCity(list, slot, resident);
  assert.equal(report.buildings[0].stage, 4);
  assert.equal(report.districts[0].name, 'Eastside');
  assert.match(cityLine(list, null), /built The/);
});

test('the daily cap stops a third building on the same day', async () => {
  const db = await runtime.getD1Database('CITY');
  const day = new Date(5000 * 600000).toISOString().slice(0, 10);
  const buildings = [0, 1].map(plot => ({ id: plot + 50, plot: plot + 10, interest: 'x' + plot, origin: 'interest', kind: 'lab', utc_day: day, started_slot: 4990, build_ticks: 1, completed_slot: 4991, name: 'n' }));
  const resident = { city: { plan: { kind: 'museum', plannedSlot: 4000, seed: 1, name: 'The X Museum', sign: 'X', suffix: 'MUSEUM', origin: 'interest', interest: 'history', interestLabel: 'history', reason: 'r' } } };
  const out = await cityStep(db, { slot: 5000, resident, profile, buildings, action: 'study' });
  assert.equal(out.statements.length, 0);
  assert.ok(resident.city.plan, 'plan waits for tomorrow');
});

test('Rocky studies in his own matching building', () => {
  const built = [{ id: 'rocky-1', name: 'The Pulsar Observatory', area: 'science' }];
  let visits = 0;
  for (let slot = 1; slot < 400; slot++) {
    const plan = planResident(null, slot, { built });
    if (plan.location === 'rocky-1') { visits++; assert.equal(plan.interest, 'science'); assert.match(plan.activity, /Pulsar Observatory/); }
  }
  assert.ok(visits > 10, 'visits ' + visits);
});
