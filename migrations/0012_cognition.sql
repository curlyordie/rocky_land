-- PR 1: Persistent cognitive state, threads, memories, stagnation log, and sleep hook.
-- Note: Remote D1 has no d1_migrations table, so worker/cognition-store.js also runs these
-- idempotent CREATE TABLE IF NOT EXISTS statements lazily on first use.

CREATE TABLE IF NOT EXISTS cognitive_state (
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
);

CREATE TABLE IF NOT EXISTS cognitive_threads (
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
);

CREATE INDEX IF NOT EXISTS idx_cognitive_threads_status ON cognitive_threads(status, priority DESC);

CREATE TABLE IF NOT EXISTS cognitive_memories (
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
);

CREATE INDEX IF NOT EXISTS idx_cognitive_memories_tier ON cognitive_memories(tier, salience DESC);

CREATE TABLE IF NOT EXISTS cognitive_stagnation (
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
);

CREATE INDEX IF NOT EXISTS idx_cognitive_stagnation_slot ON cognitive_stagnation(slot DESC);

CREATE TABLE IF NOT EXISTS cognitive_sleep_log (
  slot INTEGER PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'recorded',
  episodes_count INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
