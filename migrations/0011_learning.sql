-- Rocky's learning loop: topics he knows, what he learned in each session, how topics link, questions he still has,
-- and the ways learning changed him. The Worker also creates these on first use. Nothing is ever deleted.
CREATE TABLE IF NOT EXISTS rocky_topics (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  label TEXT,
  area TEXT,
  depth INTEGER NOT NULL DEFAULT 0,
  strength REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','faded')),
  parent TEXT,
  first_slot INTEGER NOT NULL,
  last_slot INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS rocky_learnings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slot INTEGER NOT NULL,
  topic TEXT NOT NULL,
  kind TEXT NOT NULL,
  question TEXT NOT NULL,
  summary TEXT NOT NULL,
  reaction TEXT,
  reason TEXT,
  source TEXT,
  url TEXT,
  confidence REAL NOT NULL,
  place TEXT,
  ai INTEGER NOT NULL DEFAULT 0,
  parent TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (slot, topic)
);
CREATE INDEX IF NOT EXISTS rocky_learnings_slot ON rocky_learnings(slot);
CREATE INDEX IF NOT EXISTS rocky_learnings_topic ON rocky_learnings(topic);
CREATE TABLE IF NOT EXISTS rocky_topic_links (
  a TEXT NOT NULL,
  b TEXT NOT NULL,
  weight INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (a, b)
);
CREATE TABLE IF NOT EXISTS rocky_questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  topic TEXT NOT NULL,
  question TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','answered','dropped')),
  asked_slot INTEGER NOT NULL,
  answered_slot INTEGER
);
CREATE INDEX IF NOT EXISTS rocky_questions_open ON rocky_questions(status, id);
CREATE TABLE IF NOT EXISTS rocky_growth (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slot INTEGER NOT NULL,
  kind TEXT NOT NULL,
  topic TEXT,
  text TEXT NOT NULL,
  UNIQUE (slot, text)
);
