-- The website's database. Safe to run more than once.

-- Switches the owner can flip without a deploy. key 'kill' = '1' pauses all training.
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- One row for every call to a model, with what it cost in micro-dollars. The quotas are sums over this table.
CREATE TABLE IF NOT EXISTS usage (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id            TEXT    NOT NULL,
  session_id         TEXT    NOT NULL,
  day                TEXT    NOT NULL,  -- YYYY-MM-DD, UTC
  at                 INTEGER NOT NULL,  -- milliseconds since 1970
  role               TEXT    NOT NULL,  -- coach, or listen (hearing the trainee); router and member in rows from before one coach answered every turn
  model              TEXT    NOT NULL,
  input_tokens       INTEGER NOT NULL DEFAULT 0,
  output_tokens      INTEGER NOT NULL DEFAULT 0,
  cache_read_tokens  INTEGER NOT NULL DEFAULT 0,
  cache_write_tokens INTEGER NOT NULL DEFAULT 0,
  cost_micros        INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS usage_day ON usage (day, user_id);

-- A training session: the conversation so far, and what it has cost.
CREATE TABLE IF NOT EXISTS sessions (
  id          TEXT    PRIMARY KEY,
  user_id     TEXT    NOT NULL,
  grp         TEXT    NOT NULL,
  state       TEXT    NOT NULL,  -- JSON
  turns       INTEGER NOT NULL DEFAULT 0,
  cost_micros INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

-- The training log: one card for each session, replaced as the session goes on. `body` is the card in
-- words; `fields` the same card as JSON for the progress screens (src/card.ts), NULL when the coach saved
-- none or sent fields that failed the check. A database made before `fields` gets it from add-card-fields.sql.
CREATE TABLE IF NOT EXISTS cards (
  session_id TEXT    PRIMARY KEY,
  user_id    TEXT    NOT NULL,
  grp        TEXT    NOT NULL,
  body       TEXT    NOT NULL,
  saved_at   INTEGER NOT NULL,
  fields     TEXT
);
CREATE INDEX IF NOT EXISTS cards_newest ON cards (user_id, grp, saved_at);

-- The people who may train. The owner signs in with a secret of his own and has no row here.
-- An invited trainee signs in with a code; only its SHA-256 hash is kept.
CREATE TABLE IF NOT EXISTS users (
  id         TEXT    PRIMARY KEY,
  name       TEXT    NOT NULL,
  code_hash  TEXT    NOT NULL UNIQUE,
  active     INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

-- Each new invite's code, sealed with a key made from the owner's token, so the owner's page can show it
-- again. An invite made before this table has no row here: its code was never kept.
CREATE TABLE IF NOT EXISTS invite_codes (
  user_id TEXT PRIMARY KEY,
  sealed  TEXT NOT NULL
);

-- A record of sign-ins: each time a code or token is entered and accepted, and each time one is refused.
-- The address is kept only as a short tag, enough to see that tries came from one place.
CREATE TABLE IF NOT EXISTS signins (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  at      INTEGER NOT NULL,
  user_id TEXT,              -- empty when the code was refused
  outcome TEXT    NOT NULL,  -- owner, trainee or refused
  country TEXT,
  ip_tag  TEXT
);
CREATE INDEX IF NOT EXISTS signins_at ON signins (at);
