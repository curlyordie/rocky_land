-- Rocky's finished files (PNG drawings, MP3 tunes) and the tunes he composes. The Worker also creates these tables on first use.
-- R2 is not enabled on this Cloudflare account (it needs a payment method), so files live in D1 as base64 text.
CREATE TABLE IF NOT EXISTS media_files (
  kind TEXT NOT NULL CHECK (kind IN ('drawing','tune')),
  ref INTEGER NOT NULL,
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  data TEXT NOT NULL DEFAULT '',   -- empty: the bytes are in media_chunks
  chunks INTEGER NOT NULL DEFAULT 0,
  meta TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (kind, ref)
);
-- Files are split into base64 pieces of at most 72,000 characters so no single D1 value or statement gets large.
-- A file only exists once its media_files row does: the pieces are written first, in the same batch.
CREATE TABLE IF NOT EXISTS media_chunks (
  kind TEXT NOT NULL,
  ref INTEGER NOT NULL,
  idx INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (kind, ref, idx)
);
CREATE TABLE IF NOT EXISTS tunes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slot INTEGER NOT NULL UNIQUE,
  title TEXT NOT NULL,
  topic TEXT NOT NULL,
  interest TEXT NOT NULL,
  hobby TEXT,
  mood TEXT NOT NULL,
  musical_key TEXT NOT NULL,
  tempo INTEGER NOT NULL,
  seconds REAL NOT NULL,
  why TEXT NOT NULL,
  score TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
