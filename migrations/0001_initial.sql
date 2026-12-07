-- Overtier database schema (Cloudflare D1 / SQLite).
-- Applied in a later phase. Written now so the data model is agreed up front.
-- All queries in the Worker use prepared statements with bound parameters (no string SQL).

CREATE TABLE IF NOT EXISTS users (
  id              TEXT PRIMARY KEY,               -- random UUID
  twitch_id       TEXT UNIQUE,                    -- from Twitch OAuth (Phase 8)
  twitch_login    TEXT,
  display_name    TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at      TEXT
);

-- A VALORANT account the user has connected (with consent) to display on stream.
CREATE TABLE IF NOT EXISTS players (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  puuid           TEXT NOT NULL,
  riot_name       TEXT NOT NULL,
  riot_tag        TEXT NOT NULL,
  region          TEXT NOT NULL CHECK (region IN ('eu','na','ap','kr','br','latam')),
  platform        TEXT NOT NULL DEFAULT 'pc' CHECK (platform IN ('pc','console')),
  consent_at      TEXT NOT NULL,                  -- when the user confirmed consent to show the data
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, puuid)
);

-- Optional user-provided HenrikDev key, AES-GCM encrypted with a server secret.
CREATE TABLE IF NOT EXISTS provider_keys (
  user_id         TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  provider        TEXT NOT NULL DEFAULT 'henrikdev',
  key_ciphertext  TEXT NOT NULL,
  key_iv          TEXT NOT NULL,
  key_last4       TEXT NOT NULL,
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- One row per OBS overlay link (Phase 6).
-- Until Twitch sign-in exists (Phase 8), ownership = knowing the edit key, which
-- only the creating browser has. Only SHA-256 hashes of secrets are stored.
CREATE TABLE IF NOT EXISTS overlays (
  id              TEXT PRIMARY KEY,               -- random UUID (not secret)
  user_id         TEXT REFERENCES users(id) ON DELETE CASCADE,  -- filled once accounts exist
  edit_key_hash   TEXT NOT NULL,                  -- SHA-256 of the browser's edit key
  token_hash      TEXT NOT NULL UNIQUE,           -- SHA-256 of the secret in the OBS URL
  puuid           TEXT NOT NULL,
  region          TEXT NOT NULL CHECK (region IN ('eu','na','ap','kr','br','latam')),
  platform        TEXT NOT NULL CHECK (platform IN ('pc','console')),
  consent_at      TEXT NOT NULL,                  -- when the player consented to showing stats
  name            TEXT NOT NULL,
  template_id     TEXT NOT NULL,
  config_json     TEXT NOT NULL,                  -- validated design settings
  revoked_at      TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at    TEXT                            -- last time OBS loaded it
);
CREATE INDEX IF NOT EXISTS idx_overlays_user ON overlays(user_id);

CREATE TABLE IF NOT EXISTS sessions (
  id              TEXT PRIMARY KEY,
  player_id       TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  started_at      TEXT NOT NULL,
  ended_at        TEXT,
  start_tier      INTEGER,
  start_rr        INTEGER,                        -- NULL when the API did not report it
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sessions_player ON sessions(player_id, started_at);

-- Matches counted in a session. PRIMARY KEY prevents duplicates.
CREATE TABLE IF NOT EXISTS session_matches (
  session_id      TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  match_id        TEXT NOT NULL,
  started_at      TEXT NOT NULL,
  result          TEXT NOT NULL CHECK (result IN ('win','loss','draw')),
  agent           TEXT,
  map             TEXT,
  kills           INTEGER NOT NULL DEFAULT 0,
  deaths          INTEGER NOT NULL DEFAULT 0,
  assists         INTEGER NOT NULL DEFAULT 0,
  score           INTEGER NOT NULL DEFAULT 0,
  rounds          INTEGER NOT NULL DEFAULT 0,
  headshots       INTEGER NOT NULL DEFAULT 0,
  bodyshots       INTEGER NOT NULL DEFAULT 0,
  legshots        INTEGER NOT NULL DEFAULT 0,
  rr_change       INTEGER,                        -- NULL when unknown; never guessed
  tier_after      INTEGER,
  PRIMARY KEY (session_id, match_id)
);

CREATE TABLE IF NOT EXISTS bot_commands (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  command         TEXT NOT NULL,
  template        TEXT NOT NULL,
  enabled         INTEGER NOT NULL DEFAULT 1,
  UNIQUE (user_id, command)
);

-- Note: OBS refreshes never replay old animations because the overlay page treats
-- its first load as a baseline (see public/assets/js/shared/changes.js), so no
-- per-overlay event table is needed.
