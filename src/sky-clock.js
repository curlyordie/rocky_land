// The world's sky: a real sun and moon over Dubai (Asia/Dubai, UTC+4, no daylight saving) and weather that changes
// on its own every few hours. Everything here is a pure function of the time, so every visitor sees the same sky.
// Debug: ?time=21:00&weather=rain (and optionally &date=2026-07-15) forces a preview.

export const DUBAI = { lat: 25.2, lon: 55.27, utcOffset: 4 };
export const WEATHER_KINDS = ['clear', 'cloudy', 'rain', 'fog', 'haze', 'sandstorm'];
// Weather holds for a block of hours and eases into the next block over its last stretch.
export const WEATHER_BLOCK_HOURS = 3;
const BLEND_HOURS = .5;
const rad = Math.PI / 180;

// Hours past midnight on the Dubai wall clock, plus the Dubai calendar day.
export function dubaiClock(time) {
  const shifted = new Date(+new Date(time) + DUBAI.utcOffset * 3600000);
  const start = Date.UTC(shifted.getUTCFullYear(), 0, 1);
  return {
    hours: shifted.getUTCHours() + shifted.getUTCMinutes() / 60 + shifted.getUTCSeconds() / 3600,
    dayOfYear: Math.floor((Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - start) / 86400000) + 1,
    month: shifted.getUTCMonth() + 1,
    day: Math.floor(+shifted / 86400000)
  };
}

// Sun elevation and azimuth (degrees; azimuth clockwise from north) from the usual declination / hour-angle formulas.
export function sunPosition(time) {
  const { hours, dayOfYear } = dubaiClock(time);
  const declination = 23.44 * Math.sin(2 * Math.PI * (284 + dayOfYear) / 365);
  const b = 2 * Math.PI * (dayOfYear - 81) / 364;
  const equation = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
  const solar = hours + (4 * (DUBAI.lon - DUBAI.utcOffset * 15) + equation) / 60;
  return skyPoint(declination, 15 * (solar - 12));
}

// The moon rides the same arc, lagging the sun by its phase (new moon sits with the sun, full moon opposite it).
export function moonPosition(time) {
  const synodic = 29.530588;
  const reference = Date.UTC(2000, 0, 6, 18, 14);
  const phase = (((+new Date(time) - reference) / 86400000 / synodic) % 1 + 1) % 1;
  const { dayOfYear, hours } = dubaiClock(time);
  const declination = 23.44 * Math.sin(2 * Math.PI * (284 + dayOfYear) / 365 + phase * 2 * Math.PI) * .9;
  const solar = hours + 4 * (DUBAI.lon - DUBAI.utcOffset * 15) / 60;
  const point = skyPoint(declination, 15 * (solar - 12) - phase * 360);
  // 0 at new moon, 1 at full.
  return { ...point, phase, light: (1 - Math.cos(phase * 2 * Math.PI)) / 2 };
}

function skyPoint(declination, hourAngle) {
  const lat = DUBAI.lat * rad, dec = declination * rad, h = hourAngle * rad;
  const sinAlt = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(h);
  const elevation = Math.asin(Math.max(-1, Math.min(1, sinAlt))) / rad;
  const azimuth = (Math.atan2(Math.sin(h), Math.cos(h) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) / rad + 180 + 360) % 360;
  return { elevation, azimuth };
}

// Unit vector toward a sky point in world space. The street runs north-south along z, with north at -z.
export function skyDirection({ elevation, azimuth }) {
  const e = elevation * rad, a = azimuth * rad;
  return [Math.cos(e) * Math.sin(a), Math.sin(e), -Math.cos(e) * Math.cos(a)];
}

// dawn, day, dusk or night, for labels and for the sim to read later.
export function phaseOf(time) {
  const { elevation } = sunPosition(time);
  const { hours } = dubaiClock(time);
  if (elevation > 10) return 'day';
  if (elevation > -8) return hours < 12 ? 'dawn' : 'dusk';
  return 'night';
}

const hash = n => {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};

// Dubai-flavoured odds: winters bring the cloud, the odd shower and early fog; summers bring haze and dust.
function odds(month, hour) {
  const winter = [11, 12, 1, 2, 3].includes(month);
  const summer = [6, 7, 8, 9].includes(month);
  const early = hour >= 3 && hour < 10;
  return {
    clear: summer ? 40 : 36,
    cloudy: winter ? 22 : summer ? 8 : 16,
    rain: winter ? 16 : summer ? 3 : 7,
    fog: early ? (winter ? 16 : 6) : 0,
    haze: summer ? 26 : 9,
    sandstorm: summer ? 12 : winter ? 3 : 6
  };
}

function blockWeather(block) {
  const start = block * WEATHER_BLOCK_HOURS * 3600000 - DUBAI.utcOffset * 3600000;
  const { month, hours } = dubaiClock(start);
  const table = odds(month, hours);
  const total = Object.values(table).reduce((a, b) => a + b, 0);
  let pick = hash(block) * total;
  for (const [kind, weight] of Object.entries(table)) {
    if ((pick -= weight) < 0) return { kind, strength: .65 + hash(block * 7 + 3) * .35 };
  }
  return { kind: 'clear', strength: 1 };
}

// The weather now, the weather coming next, and how far (0..1) the sky has turned toward it.
export function weatherAt(time) {
  const local = +new Date(time) + DUBAI.utcOffset * 3600000;
  const hoursIn = local / 3600000;
  const block = Math.floor(hoursIn / WEATHER_BLOCK_HOURS);
  const now = blockWeather(block);
  const next = blockWeather(block + 1);
  const left = (block + 1) * WEATHER_BLOCK_HOURS - hoursIn;
  const blend = next.kind === now.kind ? 0 : Math.max(0, Math.min(1, 1 - left / BLEND_HOURS));
  return { ...now, next: next.kind, nextStrength: next.strength, blend };
}

// Reads ?time=HH:MM, ?weather=kind and ?date=YYYY-MM-DD. Returns a clock that starts at the forced time and keeps
// running, plus a fixed weather if one was asked for.
export function previewOverrides(search = '', now = Date.now()) {
  const params = new URLSearchParams(search);
  const out = { offset: 0, weather: null };
  const time = params.get('time')?.match(/^(\d{1,2})(?::(\d{2}))?$/);
  const date = params.get('date')?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (time || date) {
    const today = new Date(now + DUBAI.utcOffset * 3600000);
    const [y, m, d] = date ? [+date[1], +date[2] - 1, +date[3]] : [today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()];
    const hours = time ? Math.min(23, +time[1]) + Math.min(59, +(time[2] ?? 0)) / 60 : dubaiClock(now).hours;
    out.offset = Date.UTC(y, m, d) + (hours - DUBAI.utcOffset) * 3600000 - now;
  }
  const weather = params.get('weather');
  if (WEATHER_KINDS.includes(weather)) out.weather = weather;
  return out;
}
