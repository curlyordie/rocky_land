CREATE TABLE IF NOT EXISTS knowledge (
  url TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  interest TEXT,
  source TEXT NOT NULL,
  observation TEXT NOT NULL,
  origin TEXT NOT NULL CHECK (origin IN ('research','chat')),
  slot INTEGER,
  learned_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  recalled INTEGER NOT NULL DEFAULT 0,
  last_recalled_at TEXT
);
CREATE INDEX IF NOT EXISTS knowledge_learned ON knowledge(learned_at);
