-- Pictures Rocky chalks on the wall. Older rows rotate off in the worker once the gallery is full.
CREATE TABLE IF NOT EXISTS drawings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slot INTEGER NOT NULL UNIQUE,
  topic TEXT NOT NULL,
  interest TEXT,
  motif TEXT NOT NULL,
  caption TEXT NOT NULL,
  why TEXT,
  source_url TEXT,
  strokes TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS drawings_slot ON drawings(slot);
