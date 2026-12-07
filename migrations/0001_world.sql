CREATE TABLE ticks (slot INTEGER PRIMARY KEY, location TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE activity (slot INTEGER PRIMARY KEY REFERENCES ticks(slot), kind TEXT NOT NULL, sentence TEXT NOT NULL);
CREATE TABLE diary (slot INTEGER PRIMARY KEY REFERENCES ticks(slot), body TEXT NOT NULL);
CREATE TABLE research (
  slot INTEGER PRIMARY KEY REFERENCES ticks(slot), source TEXT NOT NULL,
  observation TEXT NOT NULL, url TEXT NOT NULL, fixture INTEGER NOT NULL CHECK(fixture IN (0,1))
);
CREATE TABLE projects (
  slot INTEGER PRIMARY KEY REFERENCES ticks(slot), title TEXT NOT NULL,
  format TEXT NOT NULL CHECK(format IN ('svg','mid','js'))
);
CREATE TABLE artifacts (
  slot INTEGER PRIMARY KEY REFERENCES projects(slot), body TEXT NOT NULL
);
CREATE TABLE ai_usage (
  decision_slot INTEGER PRIMARY KEY REFERENCES ticks(slot), utc_day TEXT NOT NULL,
  reserved INTEGER NOT NULL CHECK(reserved > 0), status TEXT NOT NULL CHECK(status IN ('pending','complete','uncertain')),
  usage TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX ai_usage_day ON ai_usage(utc_day, status);
