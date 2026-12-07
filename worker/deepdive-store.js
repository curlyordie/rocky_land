// Storage and the public shape for Rocky's deep dives (see worker/deepdive.js for how one is chosen and run).
export const diveLimits = Object.freeze({
  minDays: 3,        // a dive lasts at least this long, even if the plan runs out (it grows the plan instead)
  maxDays: 8,        // and at most this long
  coverage: 0.8,     // wraps up once this share of the plan is read, after minDays
  maxAngles: 26,
  maxExpansions: 3,
  share: 0.8,        // share of study visits that go deeper into the current dive
  cooldownVisits: 2, // exploring visits needed after a dive before the next one is adopted from a lead
  leadDays: 3,
  perVisit: 3
});

const schema = [
  `CREATE TABLE IF NOT EXISTS rocky_dives (
    id INTEGER PRIMARY KEY AUTOINCREMENT, topic TEXT NOT NULL, slug TEXT NOT NULL, url TEXT NOT NULL, description TEXT, kind TEXT, interest TEXT, hobby TEXT,
    source TEXT NOT NULL, why TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('active','backburner','done','dropped')), score REAL NOT NULL DEFAULT 0,
    planned INTEGER NOT NULL DEFAULT 0, plan_attempts INTEGER NOT NULL DEFAULT 0, expansions INTEGER NOT NULL DEFAULT 0, started_slot INTEGER, started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ended_at TEXT, summary TEXT, guidance_id INTEGER)`,
  "CREATE UNIQUE INDEX IF NOT EXISTS rocky_dives_one_per_status ON rocky_dives(status) WHERE status IN ('active','backburner')",
  `CREATE TABLE IF NOT EXISTS rocky_dive_angles (
    id INTEGER PRIMARY KEY AUTOINCREMENT, dive_id INTEGER NOT NULL, idx INTEGER NOT NULL, kind TEXT NOT NULL, label TEXT NOT NULL, target TEXT, body TEXT, score REAL,
    status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','done','skipped')), found_title TEXT, found_url TEXT, note TEXT, done_at TEXT, UNIQUE (dive_id, idx))`,
  'CREATE INDEX IF NOT EXISTS rocky_dive_angles_dive ON rocky_dive_angles(dive_id, status)',
  `CREATE TABLE IF NOT EXISTS rocky_leads (
    slug TEXT PRIMARY KEY, title TEXT NOT NULL, url TEXT NOT NULL, description TEXT, kind TEXT, score REAL NOT NULL, related INTEGER NOT NULL DEFAULT 0,
    why TEXT, seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`
];

export async function ensureDives(db) {
  try {
    await db.batch(schema.map(sql => db.prepare(sql)));
    return true;
  } catch (error) {
    console.warn('Deep dive tables unavailable', error?.message);
    return false;
  }
}

export const utcOf = value => value ? Date.parse(String(value).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? '' : 'Z')) : NaN;
const iso = value => Number.isFinite(utcOf(value)) ? new Date(utcOf(value)).toISOString() : null;
const DAY = 86400000;

// Everything the cron needs: the active and back-burner dives (with their angles), recent leads, and how long since he last finished one.
export async function loadDives(db) {
  const empty = { active: null, backburner: null, leads: [], lastEndedAt: null, visitsSince: 0, exists: false };
  try {
    const [dives, leads, ended] = await db.batch([
      db.prepare("SELECT * FROM rocky_dives WHERE status IN ('active','backburner')"),
      db.prepare('SELECT slug, title, url, description, kind, score, related, why, seen_at FROM rocky_leads ORDER BY seen_at DESC LIMIT 40'),
      db.prepare("SELECT MAX(ended_at) AS at FROM rocky_dives WHERE status IN ('done','dropped')")
    ]);
    const rows = dives.results ?? [];
    const withAngles = async row => {
      if (!row) return null;
      const angles = (await db.prepare('SELECT idx, kind, label, target, body, score, status, found_title, found_url, note, done_at FROM rocky_dive_angles WHERE dive_id = ? ORDER BY idx').bind(row.id).all()).results ?? [];
      return { ...row, angles };
    };
    const lastEndedAt = ended.results?.[0]?.at ?? null;
    let visitsSince = 0;
    try {
      const since = lastEndedAt ?? '1970-01-01 00:00:00';
      visitsSince = (await db.prepare('SELECT COUNT(DISTINCT slot) AS n FROM rocky_research_log WHERE created_at > ?').bind(since).first())?.n ?? 0;
    } catch { /* no research log yet */ }
    return { active: await withAngles(rows.find(row => row.status === 'active')), backburner: await withAngles(rows.find(row => row.status === 'backburner')),
      leads: leads.results ?? [], lastEndedAt, visitsSince, exists: true };
  } catch {
    return empty;
  }
}

const counts = angles => {
  const done = angles.filter(item => item.status === 'done').length, skipped = angles.filter(item => item.status === 'skipped').length;
  const todo = angles.length - done - skipped;
  return { total: angles.length - skipped, done, todo, skipped };
};

const angleView = item => ({ label: item.label, kind: item.kind, title: item.found_title, url: item.found_url, note: item.note, at: iso(item.done_at) });

// The public shape of /api/rocky/interests -> deepDive.
export async function publicDives(db, now = Date.now()) {
  const state = await loadDives(db);
  if (!state.exists) return { current: null, backburner: null, past: [], leading: null };
  const shape = dive => {
    if (!dive) return null;
    const progress = counts(dive.angles);
    const done = dive.angles.filter(item => item.status === 'done').sort((a, b) => utcOf(b.done_at) - utcOf(a.done_at) || b.idx - a.idx);
    const started = utcOf(dive.started_at);
    return { id: dive.id, topic: dive.topic, url: dive.url, description: dive.description, kind: dive.kind, interest: dive.interest, hobby: dive.hobby, source: dive.source, why: dive.why,
      startedAt: iso(dive.started_at), daysIn: Math.max(0, Math.floor((now - started) / DAY)), hoursIn: Math.max(0, Math.round((now - started) / 3600000)),
      planning: !dive.planned, angles: progress, covered: done.map(angleView).slice(0, 30), recent: done.map(angleView).slice(0, 4),
      toGo: dive.angles.filter(item => item.status === 'todo').slice(0, 14).map(item => ({ label: item.label, kind: item.kind })) };
  };
  let past = [];
  try {
    const rows = (await db.prepare(`SELECT d.id, d.topic, d.url, d.description, d.interest, d.hobby, d.source, d.why, d.status, d.started_at, d.ended_at, d.summary,
      (SELECT COUNT(*) FROM rocky_dive_angles a WHERE a.dive_id = d.id AND a.status = 'done') AS done,
      (SELECT COUNT(*) FROM rocky_dive_angles a WHERE a.dive_id = d.id AND a.status != 'skipped') AS total
      FROM rocky_dives d WHERE d.status IN ('done','dropped') ORDER BY d.ended_at DESC LIMIT 12`).all()).results ?? [];
    past = rows.map(row => ({ id: row.id, topic: row.topic, url: row.url, description: row.description, interest: row.interest, hobby: row.hobby, source: row.source, why: row.why,
      status: row.status, startedAt: iso(row.started_at), endedAt: iso(row.ended_at), days: Math.max(0, Math.round((utcOf(row.ended_at) - utcOf(row.started_at)) / DAY * 10) / 10),
      angles: { done: row.done, total: row.total }, summary: row.summary }));
  } catch { /* no past dives yet */ }
  const best = [...state.leads].filter(item => now - utcOf(item.seen_at) < diveLimits.leadDays * DAY).sort((a, b) => (b.score + 8 * b.related) - (a.score + 8 * a.related))[0];
  return { current: shape(state.active), backburner: shape(state.backburner), past,
    leading: best ? { topic: best.title, url: best.url, description: best.description, kind: best.kind, score: Math.round(best.score), related: best.related, why: best.why } : null };
}
