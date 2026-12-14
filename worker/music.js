import { composeTune, moods, validScore } from '../src/music.js';
import { shortTopic } from '../src/drawings.js';
import { recentReading } from './drawings.js';
import { classifyArea } from './interests.js';

// Rocky composes now and then: a short procedural tune about whatever he is into. It costs no AI neurons; the score is
// stored here and any browser masters it to MP3 (see src/mp3.js and worker/media.js).
export const TUNES_PER_DAY = 3;
export const TUNE_GAP_SLOTS = 24;     // at least four hours between tunes
const CHANCE = .16;                   // per awake study or draw visit, once the limits allow
const DUBAI_MS = 4 * 3600000;
const mix = (slot, salt) => (Math.imul((slot ^ (salt * 104729)) >>> 0, 2654435761) >>> 0) / 4294967296;

const schema = [`CREATE TABLE IF NOT EXISTS tunes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, slot INTEGER NOT NULL UNIQUE, title TEXT NOT NULL, topic TEXT NOT NULL, interest TEXT NOT NULL,
  hobby TEXT, mood TEXT NOT NULL, musical_key TEXT NOT NULL, tempo INTEGER NOT NULL, seconds REAL NOT NULL, why TEXT NOT NULL,
  score TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
`CREATE TABLE IF NOT EXISTS media_files (
  kind TEXT NOT NULL CHECK (kind IN ('drawing','tune')), ref INTEGER NOT NULL, content_type TEXT NOT NULL, size INTEGER NOT NULL,
  data TEXT NOT NULL DEFAULT '', chunks INTEGER NOT NULL DEFAULT 0, meta TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (kind, ref))`,
`CREATE TABLE IF NOT EXISTS media_chunks (kind TEXT NOT NULL, ref INTEGER NOT NULL, idx INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (kind, ref, idx))`];
export async function ensureMedia(db) {
  try {
    await db.batch(schema.map(sql => db.prepare(sql)));
    return true;
  } catch (error) {
    console.warn('Media tables unavailable', error?.message);
    return false;
  }
}

const sqlTime = ms => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
// Midnight in Dubai, as a UTC timestamp string comparable with created_at.
export const dubaiDayStart = ms => sqlTime(Math.floor((ms + DUBAI_MS) / 86400000) * 86400000 - DUBAI_MS);

// Whether the limits allow another tune: three a day (Dubai days) and four hours apart.
export async function tuneAllowed(db, slot, now) {
  const row = await db.prepare('SELECT MAX(slot) AS last, SUM(created_at >= ?) AS today FROM tunes').bind(dubaiDayStart(now)).first();
  return (row?.today ?? 0) < TUNES_PER_DAY && (row?.last == null || slot - row.last >= TUNE_GAP_SLOTS);
}

export async function recentTuneTopics(db, limit = 10) {
  const rows = await db.prepare('SELECT topic FROM tunes ORDER BY id DESC LIMIT ?').bind(limit).all();
  return (rows.results ?? []).map(row => row.topic);
}

// What the tune is about: an active hobby now and then, otherwise something he just read, otherwise his strongest interest.
export function chooseTuneSubject({ slot, reading = [], profile = null, recent = [] }) {
  const done = new Set(recent.map(topic => shortTopic(topic).toLowerCase()));
  const areaOf = item => moods[item.interest] ? item.interest : classifyArea({ title: item.title, observation: item.observation }) ?? null;
  const top = (profile?.interests ?? []).filter(item => moods[item.id]).sort((a, b) => b.score - a.score)[0];
  const hobbies = (profile?.hobbies ?? []).filter(item => item.status === 'active' && moods[item.interest]);
  const fresh = reading.filter(item => item.title && !done.has(shortTopic(item.title).toLowerCase())).slice(0, 4);
  const roll = mix(slot, 177);
  const dive = profile?.deepDive?.current;
  if (dive?.topic && mix(slot, 175) < .3 && !done.has(shortTopic(dive.topic).toLowerCase())) {
    return { topic: dive.topic, interest: moods[dive.interest] ? dive.interest : top?.id ?? 'music', hobby: null };
  }
  if (roll < .22 && hobbies.length) {
    const hobby = hobbies[Math.floor(mix(slot, 178) * hobbies.length)];
    if (!done.has(hobby.label.toLowerCase())) return { topic: hobby.label, interest: hobby.interest, hobby: hobby.label };
  }
  if (roll < .8 && fresh.length) {
    const item = fresh[Math.floor(mix(slot, 179) * fresh.length)];
    return { topic: item.title, interest: areaOf(item) ?? top?.id ?? 'music', hobby: null };
  }
  const interest = top?.id ?? 'music';
  const wander = ['Neon Ward', 'the walk home', 'the café window', 'Ricky', 'the night market', 'rainy streets'];
  return { topic: top?.label ?? wander[Math.floor(mix(slot, 180) * wander.length)], interest, hobby: null };
}

// A statement for the tick batch, or null when he isn't composing this visit. Pure apart from the budget lookups.
export async function planTune(db, { slot, now, reading, profile, force = false, deliberate=false, phrasing=null, subject:requested=null }) {
  if (!force && !deliberate && mix(slot, 171) >= CHANCE) return null;
  if (!await ensureMedia(db)) return null;
  if (!force && !await tuneAllowed(db, slot, now)) return null;
  const subject = requested ? {topic:requested,interest:'music',hobby:null} : chooseTuneSubject({ slot, reading: reading ?? await recentReading(db, 6), profile, recent: await recentTuneTopics(db).catch(() => []) });
  const tune = composeTune({ ...subject, seed: slot, phraseRest:!!phrasing });
  if (!validScore(tune.score)) return null;
  return {
    ...tune,
    statement: db.prepare('INSERT OR IGNORE INTO tunes (slot, title, topic, interest, hobby, mood, musical_key, tempo, seconds, why, score, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(slot, tune.title, tune.topic, tune.interest, tune.hobby, tune.mood, tune.key, tune.tempo, tune.seconds, tune.why, JSON.stringify(tune.score), sqlTime(now))
  };
}
