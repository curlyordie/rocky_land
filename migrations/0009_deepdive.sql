-- Rocky's deep dives: one specific real-world fascination at a time, worked through a plan of angles over several days.
-- The Worker also creates these on first use. Nothing is ever deleted.
CREATE TABLE IF NOT EXISTS rocky_dives (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  topic TEXT NOT NULL,
  slug TEXT NOT NULL,
  url TEXT NOT NULL,
  description TEXT,
  kind TEXT,
  interest TEXT,
  hobby TEXT,
  source TEXT NOT NULL,
  why TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','backburner','done','dropped')),
  score REAL NOT NULL DEFAULT 0,
  planned INTEGER NOT NULL DEFAULT 0,
  plan_attempts INTEGER NOT NULL DEFAULT 0,
  expansions INTEGER NOT NULL DEFAULT 0,
  started_slot INTEGER,
  started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ended_at TEXT,
  summary TEXT,
  guidance_id INTEGER
);
-- At most one active dive and one on the back burner.
CREATE UNIQUE INDEX IF NOT EXISTS rocky_dives_one_per_status ON rocky_dives(status) WHERE status IN ('active','backburner');
CREATE TABLE IF NOT EXISTS rocky_dive_angles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dive_id INTEGER NOT NULL,
  idx INTEGER NOT NULL,
  kind TEXT NOT NULL,
  label TEXT NOT NULL,
  target TEXT,
  body TEXT,
  score REAL,
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','done','skipped')),
  found_title TEXT,
  found_url TEXT,
  note TEXT,
  done_at TEXT,
  UNIQUE (dive_id, idx)
);
CREATE INDEX IF NOT EXISTS rocky_dive_angles_dive ON rocky_dive_angles(dive_id, status);
-- Strong specific articles he has come across while exploring: the candidates for his next fascination.
CREATE TABLE IF NOT EXISTS rocky_leads (
  slug TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  description TEXT,
  kind TEXT,
  score REAL NOT NULL,
  related INTEGER NOT NULL DEFAULT 0,
  why TEXT,
  seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
