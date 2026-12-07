-- Buildings Rocky decides to put up himself. The Worker also creates this table on first use. Nothing is ever deleted.
CREATE TABLE IF NOT EXISTS city_buildings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plot INTEGER NOT NULL UNIQUE,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  sign TEXT NOT NULL,
  suffix TEXT NOT NULL,
  origin TEXT NOT NULL CHECK (origin IN ('hobby','interest')),
  interest TEXT NOT NULL,
  interest_label TEXT NOT NULL,
  reason TEXT NOT NULL,
  seed INTEGER NOT NULL,
  planned_slot INTEGER NOT NULL,
  started_slot INTEGER NOT NULL,
  build_ticks INTEGER NOT NULL,
  completed_slot INTEGER,
  utc_day TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS city_buildings_day ON city_buildings(utc_day);
