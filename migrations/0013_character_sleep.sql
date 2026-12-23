-- PR 2: Evolving character sheet (creator baseline vs self-developed) and real sleep consolidation audit log
-- Remote D1 has no d1_migrations table, so worker/character-sheet.js also runs idempotent CREATE TABLE IF NOT EXISTS lazily

CREATE TABLE IF NOT EXISTS character_sheet_traits (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('like','cares','fears','interests','preferences','beliefs','relationships','ambitions')),
  origin TEXT NOT NULL CHECK (origin IN ('creator','self_developed')),
  text TEXT NOT NULL,
  numeric_value REAL,
  baseline_value REAL,
  confidence REAL NOT NULL DEFAULT 0.7,
  evidence_ids_json TEXT NOT NULL DEFAULT '[]',
  evidence_count INTEGER NOT NULL DEFAULT 0,
  revision_history_json TEXT NOT NULL DEFAULT '[]',
  linked_thread_id TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','retired')),
  created_at_ms INTEGER NOT NULL DEFAULT 0,
  updated_at_ms INTEGER NOT NULL DEFAULT 0,
  last_seen_slot INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_character_sheet_cat ON character_sheet_traits(category, status, origin);

CREATE TABLE IF NOT EXISTS character_sheet_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trait_id TEXT NOT NULL,
  category TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('added','updated','retired','rejected')),
  reason TEXT NOT NULL DEFAULT '',
  evidence_ids_json TEXT NOT NULL DEFAULT '[]',
  slot INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_character_sheet_hist_slot ON character_sheet_history(slot DESC);

CREATE TABLE IF NOT EXISTS sleep_consolidation_runs (
  slot INTEGER PRIMARY KEY,
  tier TEXT NOT NULL CHECK (tier IN ('quality','fast','deterministic')),
  neurons_used INTEGER NOT NULL DEFAULT 0,
  episodes_reviewed INTEGER NOT NULL DEFAULT 0,
  memories_promoted INTEGER NOT NULL DEFAULT 0,
  memories_merged INTEGER NOT NULL DEFAULT 0,
  memories_decayed INTEGER NOT NULL DEFAULT 0,
  beliefs_updated INTEGER NOT NULL DEFAULT 0,
  threads_parked INTEGER NOT NULL DEFAULT 0,
  traits_applied_json TEXT NOT NULL DEFAULT '[]',
  traits_rejected_json TEXT NOT NULL DEFAULT '[]',
  evidence_ids_json TEXT NOT NULL DEFAULT '[]',
  summary TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
