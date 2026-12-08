-- Rocky and Ricky's own conversations (Ricky answers with noises and actions). The Worker also creates this on first use.
CREATE TABLE IF NOT EXISTS ricky_chats (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slot INTEGER NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  kind TEXT NOT NULL,
  topic TEXT,
  mood TEXT,
  place TEXT,
  lines TEXT NOT NULL
);
