CREATE TABLE IF NOT EXISTS chat_usage (
  request_id TEXT PRIMARY KEY,
  utc_day TEXT NOT NULL,
  visitor TEXT NOT NULL,
  requested_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reserved INTEGER NOT NULL CHECK (reserved > 0),
  status TEXT NOT NULL CHECK (status IN ('pending','complete','uncertain'))
);
CREATE INDEX IF NOT EXISTS chat_usage_day ON chat_usage(utc_day,status);
CREATE INDEX IF NOT EXISTS chat_usage_visitor ON chat_usage(utc_day,visitor,requested_at);
