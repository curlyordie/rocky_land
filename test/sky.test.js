import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dubaiClock, moonPosition, phaseOf, previewOverrides, sunPosition, weatherAt, WEATHER_KINDS } from '../src/sky-clock.js';

const dubai = (iso, hh) => Date.parse(`${iso}T${String(hh).padStart(2, '0')}:00:00+04:00`);

test('Dubai clock is UTC+4', () => {
  assert.equal(dubaiClock(Date.parse('2026-12-08T20:30:00Z')).hours, 0.5);
});

test('the sun rises around 7am and sets around 5:30pm in December', () => {
  assert.ok(sunPosition(dubai('2026-12-08', 6)).elevation < 0);
  assert.ok(sunPosition(dubai('2026-12-08', 8)).elevation > 5);
  assert.ok(sunPosition(dubai('2026-12-08', 12)).elevation > 35);
  assert.ok(sunPosition(dubai('2026-12-08', 17)).elevation > 0);
  assert.ok(sunPosition(dubai('2026-12-08', 18)).elevation < 0);
  // Rocky's bedtime (1am to 6am) is always dark.
  for (const h of [1, 2, 3, 4, 5]) assert.equal(phaseOf(dubai('2026-06-21', h)) === 'day', false);
  // Midday sun is to the south.
  const noon = sunPosition(dubai('2026-12-08', 12));
  assert.ok(noon.azimuth > 150 && noon.azimuth < 210);
});

test('the moon follows its phase', () => {
  const m = moonPosition(Date.parse('2026-12-24T12:00:00Z'));
  assert.ok(m.light >= 0 && m.light <= 1);
});

test('weather is deterministic and changes by itself', () => {
  const t = dubai('2026-12-08', 14);
  assert.deepEqual(weatherAt(t), weatherAt(t + 60000));
  const seen = new Set();
  for (let h = 0; h < 24 * 60; h += 3) seen.add(weatherAt(t + h * 3600000).kind);
  assert.ok(seen.size >= 4, [...seen].join());
  for (const kind of seen) assert.ok(WEATHER_KINDS.includes(kind));
  // No fog in the afternoon.
  for (let d = 0; d < 60; d++) assert.notEqual(weatherAt(dubai('2026-12-08', 15) + d * 86400000).kind, 'fog');
});

test('preview overrides force a time and weather', () => {
  const now = Date.parse('2026-12-08T08:00:00Z');
  const o = previewOverrides('?time=21:00&weather=rain', now);
  assert.equal(o.weather, 'rain');
  assert.equal(dubaiClock(now + o.offset).hours, 21);
  assert.equal(previewOverrides('?weather=snow', now).weather, null);
  assert.equal(previewOverrides('', now).offset, 0);
});
