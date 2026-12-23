// Persistent D1 store for Rocky's cognitive state, threads, waiting room, memories,
// stagnation evidence, and PR 2 sleep consolidation hook.
// Remote D1 does not use d1_migrations, so ensureCognitionTables() lazily runs
// idempotent CREATE TABLE IF NOT EXISTS statements on first access.

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS cognitive_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    slot INTEGER NOT NULL DEFAULT 0,
    mood REAL NOT NULL DEFAULT 0.1,
    energy REAL NOT NULL DEFAULT 0.6,
    attention_capacity REAL NOT NULL DEFAULT 4.8,
    attention_used REAL NOT NULL DEFAULT 0,
    working_memory_json TEXT NOT NULL DEFAULT '[]',
    last_snapshot_json TEXT,
    last_delta_json TEXT,
    last_wake_slot INTEGER NOT NULL DEFAULT 0,
    last_wake_tier TEXT NOT NULL DEFAULT 'skip',
    next_wake_trigger TEXT,
    last_sleep_slot INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS cognitive_threads (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('question','want','intention','project','worry','promise','ambition','idea')),
    status TEXT NOT NULL CHECK (status IN ('active','paused','waiting_room','completed','abandoned')),
    title TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    priority REAL NOT NULL DEFAULT 1.0,
    attention_cost REAL NOT NULL DEFAULT 1.0,
    resurface_trigger TEXT NOT NULL DEFAULT '',
    progress_notes TEXT NOT NULL DEFAULT '[]',
    created_slot INTEGER NOT NULL,
    updated_slot INTEGER NOT NULL,
    last_surfaced_slot INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS idx_cognitive_threads_status ON cognitive_threads(status, priority DESC)`,
  `CREATE TABLE IF NOT EXISTS cognitive_memories (
    id TEXT PRIMARY KEY,
    memory_type TEXT NOT NULL CHECK (memory_type IN ('episodic','semantic','procedural')),
    tier TEXT NOT NULL CHECK (tier IN ('working','long_term')),
    text TEXT NOT NULL,
    tags_json TEXT NOT NULL DEFAULT '[]',
    salience REAL NOT NULL DEFAULT 1.0,
    half_life_days REAL NOT NULL DEFAULT 21.0,
    recalled_count INTEGER NOT NULL DEFAULT 0,
    revises_id TEXT,
    consolidated INTEGER NOT NULL DEFAULT 0,
    source_ref TEXT,
    created_slot INTEGER NOT NULL,
    last_recalled_slot INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS idx_cognitive_memories_tier ON cognitive_memories(tier, salience DESC)`,
  `CREATE TABLE IF NOT EXISTS cognitive_stagnation (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slot INTEGER NOT NULL,
    dimension TEXT NOT NULL CHECK (dimension IN ('decision','activity','research','failure_loop','creative')),
    signature TEXT NOT NULL,
    repeat_count INTEGER NOT NULL DEFAULT 1,
    similarity REAL NOT NULL DEFAULT 0,
    mood_penalty REAL NOT NULL DEFAULT 0,
    evidence_json TEXT NOT NULL DEFAULT '{}',
    surfaced INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS idx_cognitive_stagnation_slot ON cognitive_stagnation(slot DESC)`,
  `CREATE TABLE IF NOT EXISTS cognitive_sleep_log (
    slot INTEGER PRIMARY KEY,
    status TEXT NOT NULL DEFAULT 'recorded',
    episodes_count INTEGER NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
];

const bootstrapped = new WeakSet();

export const clampAxis = (value, min = -1, max = 1) =>
  Math.round(Math.min(max, Math.max(min, Number.isFinite(value) ? value : 0)) * 1000) / 1000;

// Fatigue-scaled attention capacity: 2.0 when exhausted (-1 / 0%), up to 6.0 when rested (+1 / 100%).
export function computeAttentionCapacity(energy) {
  const normalized = energy > 1 ? Math.max(0, Math.min(1, energy / 100)) : Math.max(0, Math.min(1, (energy + 1) / 2));
  return Math.round((2 + normalized * 4) * 100) / 100;
}

function parseJson(raw, fallback) {
  if (typeof raw !== 'string' || !raw) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}

export async function ensureCognitionTables(db) {
  if (!db) return false;
  if (bootstrapped.has(db)) return true;
  await db.batch(SCHEMA_STATEMENTS.map(sql => db.prepare(sql)));
  bootstrapped.add(db);
  return true;
}

export async function loadCognitiveState(db) {
  await ensureCognitionTables(db);
  const row = await db.prepare('SELECT * FROM cognitive_state WHERE id = 1').first();
  if (!row) {
    return {
      slot: 0,
      mood: 0.1,
      energy: 0.6,
      attentionCapacity: computeAttentionCapacity(0.6),
      attentionUsed: 0,
      workingMemory: [],
      lastSnapshot: null,
      lastDelta: null,
      lastWakeSlot: 0,
      lastWakeTier: 'skip',
      nextWakeTrigger: null,
      lastSleepSlot: 0,
    };
  }
  return {
    slot: row.slot,
    mood: clampAxis(row.mood),
    energy: clampAxis(row.energy),
    attentionCapacity: Number(row.attention_capacity ?? computeAttentionCapacity(row.energy)),
    attentionUsed: Number(row.attention_used ?? 0),
    workingMemory: parseJson(row.working_memory_json, []).slice(0, 8),
    lastSnapshot: parseJson(row.last_snapshot_json, null),
    lastDelta: parseJson(row.last_delta_json, null),
    lastWakeSlot: row.last_wake_slot ?? 0,
    lastWakeTier: row.last_wake_tier ?? 'skip',
    nextWakeTrigger: row.next_wake_trigger ?? null,
    lastSleepSlot: row.last_sleep_slot ?? 0,
  };
}

export async function saveCognitiveState(db, state) {
  await ensureCognitionTables(db);
  const mood = clampAxis(state.mood);
  const energy = clampAxis(state.energy);
  const capacity = Number.isFinite(state.attentionCapacity) ? state.attentionCapacity : computeAttentionCapacity(energy);
  const used = Math.max(0, Number(state.attentionUsed ?? 0));
  const working = Array.isArray(state.workingMemory) ? state.workingMemory.slice(0, 8) : [];
  await db.prepare(`
    INSERT INTO cognitive_state (
      id, slot, mood, energy, attention_capacity, attention_used,
      working_memory_json, last_snapshot_json, last_delta_json,
      last_wake_slot, last_wake_tier, next_wake_trigger, last_sleep_slot, updated_at
    ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(id) DO UPDATE SET
      slot = excluded.slot,
      mood = excluded.mood,
      energy = excluded.energy,
      attention_capacity = excluded.attention_capacity,
      attention_used = excluded.attention_used,
      working_memory_json = excluded.working_memory_json,
      last_snapshot_json = excluded.last_snapshot_json,
      last_delta_json = excluded.last_delta_json,
      last_wake_slot = excluded.last_wake_slot,
      last_wake_tier = excluded.last_wake_tier,
      next_wake_trigger = excluded.next_wake_trigger,
      last_sleep_slot = excluded.last_sleep_slot,
      updated_at = CURRENT_TIMESTAMP
  `).bind(
    state.slot ?? 0,
    mood,
    energy,
    capacity,
    used,
    JSON.stringify(working),
    state.lastSnapshot ? JSON.stringify(state.lastSnapshot) : null,
    state.lastDelta ? JSON.stringify(state.lastDelta) : null,
    state.lastWakeSlot ?? 0,
    state.lastWakeTier ?? 'skip',
    state.nextWakeTrigger ?? null,
    state.lastSleepSlot ?? 0
  ).run();
}

export async function listThreads(db, { statuses = null, limit = 24 } = {}) {
  await ensureCognitionTables(db);
  let rows;
  if (Array.isArray(statuses) && statuses.length) {
    const placeholders = statuses.map(() => '?').join(',');
    rows = (await db.prepare(
      `SELECT * FROM cognitive_threads WHERE status IN (${placeholders}) ORDER BY priority DESC, updated_slot DESC LIMIT ?`
    ).bind(...statuses, limit).all()).results ?? [];
  } else {
    rows = (await db.prepare(
      'SELECT * FROM cognitive_threads ORDER BY priority DESC, updated_slot DESC LIMIT ?'
    ).bind(limit).all()).results ?? [];
  }
  return rows.map(row => ({
    id: row.id,
    kind: row.kind,
    status: row.status,
    title: row.title,
    detail: row.detail,
    priority: Number(row.priority),
    attentionCost: Number(row.attention_cost),
    resurfaceTrigger: row.resurface_trigger,
    progressNotes: parseJson(row.progress_notes, []),
    createdSlot: row.created_slot,
    updatedSlot: row.updated_slot,
    lastSurfacedSlot: row.last_surfaced_slot,
  }));
}

export function activeAttentionLoad(threads) {
  return Math.round(
    threads
      .filter(item => item.status === 'active')
      .reduce((sum, item) => sum + Math.max(0.25, Number(item.attentionCost ?? 1)), 0) * 100
  ) / 100;
}

export async function upsertThread(db, thread, { attentionCapacity = 6 } = {}) {
  await ensureCognitionTables(db);
  const existing = await listThreads(db, { statuses: ['active'] });
  const otherActive = existing.filter(item => item.id !== thread.id);
  const used = activeAttentionLoad(otherActive);
  const cost = Math.max(0.25, Math.min(3, Number(thread.attentionCost ?? 1)));
  let status = thread.status ?? 'active';
  // Enforce attention budget: park into waiting_room (0 load) when active capacity is full.
  if (status === 'active' && used + cost > attentionCapacity) {
    status = 'waiting_room';
  }
  const notes = Array.isArray(thread.progressNotes) ? thread.progressNotes.slice(-10) : [];
  await db.prepare(`
    INSERT INTO cognitive_threads (
      id, kind, status, title, detail, priority, attention_cost,
      resurface_trigger, progress_notes, created_slot, updated_slot, last_surfaced_slot
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      kind = excluded.kind,
      status = excluded.status,
      title = excluded.title,
      detail = excluded.detail,
      priority = excluded.priority,
      attention_cost = excluded.attention_cost,
      resurface_trigger = excluded.resurface_trigger,
      progress_notes = excluded.progress_notes,
      updated_slot = excluded.updated_slot,
      last_surfaced_slot = excluded.last_surfaced_slot
  `).bind(
    thread.id,
    thread.kind ?? 'intention',
    status,
    String(thread.title ?? '').slice(0, 140),
    String(thread.detail ?? '').slice(0, 400),
    Number(thread.priority ?? 1),
    cost,
    String(thread.resurfaceTrigger ?? '').slice(0, 120),
    JSON.stringify(notes),
    thread.createdSlot ?? thread.updatedSlot ?? 0,
    thread.updatedSlot ?? 0,
    thread.lastSurfacedSlot ?? 0
  ).run();
  return { ...thread, status, attentionCost: cost };
}

// Waiting-room thoughts carry 0 attention load while parked and resurface when a matching
// topic/event/idle-curiosity trigger fires and attention capacity has room.
export async function resurfaceWaitingThreads(db, { slot, delta, keywords = [], attentionCapacity = 4, limit = 2 } = {}) {
  await ensureCognitionTables(db);
  const all = await listThreads(db, { statuses: ['active', 'waiting_room'], limit: 40 });
  let used = activeAttentionLoad(all);
  const waiting = all.filter(item => item.status === 'waiting_room');
  const triggerSet = new Set((delta?.triggers ?? []).map(t => String(t).toLowerCase()));
  const kwLower = keywords.map(k => String(k).toLowerCase()).filter(Boolean);
  const resurfaced = [];

  for (const item of waiting) {
    if (resurfaced.length >= limit) break;
    if (slot - (item.lastSurfacedSlot ?? 0) < 3) continue;
    const rule = (item.resurfaceTrigger || '').toLowerCase();
    const text = (item.title + ' ' + item.detail).toLowerCase();
    const matchedTrigger =
      (rule && triggerSet.has(rule)) ||
      (rule.startsWith('topic:') && kwLower.some(k => k.includes(rule.slice(6)) || rule.slice(6).includes(k))) ||
      (rule === 'idle' && triggerSet.has('curiosity_idle')) ||
      (!rule && triggerSet.has('curiosity_idle') && slot - item.updatedSlot >= 6) ||
      (kwLower.length > 0 && kwLower.some(k => k.length >= 4 && text.includes(k)));

    if (!matchedTrigger) continue;
    if (used + item.attentionCost > attentionCapacity) continue;

    used = Math.round((used + item.attentionCost) * 100) / 100;
    await db.prepare(
      'UPDATE cognitive_threads SET status = ?, updated_slot = ?, last_surfaced_slot = ? WHERE id = ?'
    ).bind('active', slot, slot, item.id).run();
    resurfaced.push({ ...item, status: 'active', lastSurfacedSlot: slot });
  }
  return resurfaced;
}

export async function recordMemory(db, mem) {
  await ensureCognitionTables(db);
  const id = mem.id ?? `mem-${mem.createdSlot ?? 0}-${Math.random().toString(36).slice(2, 8)}`;
  const tags = Array.isArray(mem.tags) ? mem.tags.slice(0, 8) : [];
  await db.prepare(`
    INSERT INTO cognitive_memories (
      id, memory_type, tier, text, tags_json, salience, half_life_days,
      recalled_count, revises_id, consolidated, source_ref, created_slot, last_recalled_slot
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      text = excluded.text,
      tags_json = excluded.tags_json,
      salience = excluded.salience,
      recalled_count = excluded.recalled_count,
      revises_id = excluded.revises_id,
      consolidated = excluded.consolidated,
      last_recalled_slot = excluded.last_recalled_slot
  `).bind(
    id,
    mem.memoryType ?? 'episodic',
    mem.tier ?? 'working',
    String(mem.text ?? '').slice(0, 500),
    JSON.stringify(tags),
    Number(mem.salience ?? 1),
    Number(mem.halfLifeDays ?? 21),
    Number(mem.recalledCount ?? 0),
    mem.revisesId ?? null,
    mem.consolidated ? 1 : 0,
    mem.sourceRef ?? null,
    mem.createdSlot ?? 0,
    mem.lastRecalledSlot ?? 0
  ).run();
  return id;
}

export async function queryRelevantMemories(db, { keywords = [], limit = 6 } = {}) {
  await ensureCognitionTables(db);
  const rows = (await db.prepare(
    'SELECT * FROM cognitive_memories ORDER BY salience DESC, created_slot DESC LIMIT 40'
  ).all()).results ?? [];
  const terms = keywords.map(k => String(k).toLowerCase()).filter(k => k.length >= 3);
  const scored = rows.map(row => {
    const tags = parseJson(row.tags_json, []);
    const hay = (row.text + ' ' + tags.join(' ')).toLowerCase();
    const hits = terms.reduce((n, term) => n + (hay.includes(term) ? 1 : 0), 0);
    const score = Number(row.salience ?? 1) + hits * 1.5 + (row.memory_type === 'procedural' ? 0.5 : 0);
    return {
      id: row.id,
      memoryType: row.memory_type,
      tier: row.tier,
      text: row.text,
      tags,
      salience: Number(row.salience),
      halfLifeDays: Number(row.half_life_days),
      recalledCount: row.recalled_count,
      revisesId: row.revises_id,
      consolidated: Boolean(row.consolidated),
      sourceRef: row.source_ref,
      createdSlot: row.created_slot,
      score,
    };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

export async function recordStagnation(db, entry) {
  await ensureCognitionTables(db);
  await db.prepare(`
    INSERT INTO cognitive_stagnation (
      slot, dimension, signature, repeat_count, similarity, mood_penalty, evidence_json, surfaced
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    entry.slot ?? 0,
    entry.dimension ?? 'decision',
    String(entry.signature ?? '').slice(0, 160),
    Number(entry.repeatCount ?? 1),
    Number(entry.similarity ?? 0),
    Number(entry.moodPenalty ?? 0),
    JSON.stringify(entry.evidence ?? {}),
    entry.surfaced ? 1 : 0
  ).run();
}

export async function recentStagnation(db, limit = 6) {
  await ensureCognitionTables(db);
  const rows = (await db.prepare(
    'SELECT * FROM cognitive_stagnation ORDER BY id DESC LIMIT ?'
  ).bind(limit).all()).results ?? [];
  return rows.map(row => ({
    id: row.id,
    slot: row.slot,
    dimension: row.dimension,
    signature: row.signature,
    repeatCount: row.repeat_count,
    similarity: Number(row.similarity),
    moodPenalty: Number(row.mood_penalty),
    evidence: parseJson(row.evidence_json, {}),
    surfaced: Boolean(row.surfaced),
  }));
}

// PR 2 hook: records sleep entry/completion without fabricating traits or fake consolidation.
export async function recordSleepHook(db, { slot, status = 'recorded', episodesCount = 0, notes = '' }) {
  await ensureCognitionTables(db);
  await db.prepare(`
    INSERT OR REPLACE INTO cognitive_sleep_log (slot, status, episodes_count, notes)
    VALUES (?, ?, ?, ?)
  `).bind(slot, status, episodesCount, String(notes).slice(0, 240)).run();
}
