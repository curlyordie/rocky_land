-- What visitors tell Rocky to stay away from or look into next. The research cron reads this on every visit.
CREATE TABLE IF NOT EXISTS research_guidance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('avoid','suggest')),
  topic TEXT NOT NULL,
  reason TEXT,
  from_visitor TEXT,
  reply TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','done','unfound','dropped','lifted')),
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at TEXT,
  resolved_title TEXT,
  resolved_url TEXT
);
CREATE INDEX IF NOT EXISTS research_guidance_status ON research_guidance(status, kind, created_at);
