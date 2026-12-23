CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS usage (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id            TEXT    NOT NULL,
  session_id         TEXT    NOT NULL,
  day                TEXT    NOT NULL,
  at                 INTEGER NOT NULL,
  role               TEXT    NOT NULL,
  model              TEXT    NOT NULL,
  input_tokens       INTEGER NOT NULL DEFAULT 0,
  output_tokens      INTEGER NOT NULL DEFAULT 0,
  cache_read_tokens  INTEGER NOT NULL DEFAULT 0,
  cache_write_tokens INTEGER NOT NULL DEFAULT 0,
  cost_micros        INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS usage_day ON usage (day, user_id);

CREATE TABLE IF NOT EXISTS sessions (
  id          TEXT    PRIMARY KEY,
  user_id     TEXT    NOT NULL,
  grp         TEXT    NOT NULL,
  state       TEXT    NOT NULL,
  turns       INTEGER NOT NULL DEFAULT 0,
  cost_micros INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS cards (
  session_id TEXT    PRIMARY KEY,
  user_id    TEXT    NOT NULL,
  grp        TEXT    NOT NULL,
  body       TEXT    NOT NULL,
  saved_at   INTEGER NOT NULL,
  fields     TEXT
);
CREATE INDEX IF NOT EXISTS cards_newest ON cards (user_id, grp, saved_at);

CREATE TABLE IF NOT EXISTS users (
  id         TEXT    PRIMARY KEY,
  name       TEXT    NOT NULL,
  code_hash  TEXT    NOT NULL UNIQUE,
  active     INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS invite_codes (
  user_id TEXT PRIMARY KEY,
  sealed  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS signins (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  at      INTEGER NOT NULL,
  user_id TEXT,
  outcome TEXT    NOT NULL,
  country TEXT,
  ip_tag  TEXT
);
CREATE INDEX IF NOT EXISTS signins_at ON signins (at);

CREATE TABLE IF NOT EXISTS sittings (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     TEXT    NOT NULL,
  session_id  TEXT    NOT NULL,
  mode        TEXT    NOT NULL,
  day         TEXT    NOT NULL,
  started_at  INTEGER NOT NULL,
  last_at     INTEGER NOT NULL,
  turns       INTEGER NOT NULL DEFAULT 0,
  cost_micros INTEGER NOT NULL DEFAULT 0,
  listen_ms   INTEGER NOT NULL DEFAULT 0,
  closed_at   INTEGER
);
CREATE INDEX IF NOT EXISTS sittings_day ON sittings (user_id, day);
CREATE INDEX IF NOT EXISTS sittings_session ON sittings (session_id);

CREATE TABLE IF NOT EXISTS own_answers (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  day         TEXT    NOT NULL,
  grp         TEXT    NOT NULL,
  member_line TEXT    NOT NULL,
  answer      TEXT    NOT NULL,
  try_saying  TEXT    NOT NULL,
  rests_on    TEXT    NOT NULL
);
