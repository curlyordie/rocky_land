-- Feeds and treats visitors give Ricky. slot stays NULL until a scheduled tick applies them to Rocky's stock.
CREATE TABLE IF NOT EXISTS ricky_feeds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('feed','treat')),
  visitor TEXT NOT NULL,
  utc_day TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  slot INTEGER
);
