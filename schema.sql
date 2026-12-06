PRAGMA journal_mode=WAL;

CREATE TABLE IF NOT EXISTS rooms (
    code TEXT PRIMARY KEY,
    config TEXT NOT NULL,
    created_at REAL NOT NULL,
    touched REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY,
    room TEXT NOT NULL,
    name TEXT NOT NULL,
    state TEXT NOT NULL,
    role TEXT NOT NULL,
    team INTEGER NOT NULL,
    is_bot INTEGER NOT NULL DEFAULT 0,
    joined_at REAL NOT NULL,
    last_seen REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_players_room ON players(room);

CREATE TABLE IF NOT EXISTS answers (
    room TEXT NOT NULL,
    player_id TEXT NOT NULL,
    q_idx INTEGER NOT NULL,
    meta TEXT NOT NULL DEFAULT '{}',
    elapsed_ms INTEGER NOT NULL,
    accuracy_pts INTEGER NOT NULL,
    speed_pts INTEGER NOT NULL,
    streak_pts INTEGER NOT NULL,
    total_pts INTEGER NOT NULL,
    submitted_at REAL NOT NULL,
    PRIMARY KEY (room, player_id, q_idx)
);
CREATE INDEX IF NOT EXISTS idx_answers_room_q ON answers(room, q_idx);

CREATE TABLE IF NOT EXISTS team_round_scores (
    room TEXT NOT NULL,
    q_idx INTEGER NOT NULL,
    team INTEGER NOT NULL,
    avg_score INTEGER NOT NULL,
    synergy_bonus INTEGER NOT NULL,
    total_pts INTEGER NOT NULL,
    submitted_count INTEGER NOT NULL,
    member_count INTEGER NOT NULL,
    PRIMARY KEY (room, q_idx, team)
);

CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room TEXT NOT NULL,
    kind TEXT NOT NULL,
    payload TEXT NOT NULL,
    created_at REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_room ON events(room, id);

CREATE TABLE IF NOT EXISTS game_library (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    type TEXT NOT NULL,
    category TEXT NOT NULL,
    duration INTEGER NOT NULL DEFAULT 35,
    config TEXT NOT NULL,
    is_builtin INTEGER NOT NULL DEFAULT 0,
    updated_at REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS session_plans (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    items TEXT NOT NULL,
    is_builtin INTEGER NOT NULL DEFAULT 0,
    updated_at REAL NOT NULL
);

PRAGMA user_version=4;
