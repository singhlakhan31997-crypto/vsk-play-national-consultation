-- Shared Platform Foundation + VSK Pulse Schema (SQLite WAL)
-- Designed cleanly so VSK Roundtable (Phase 3) reuses events, sessions, participants & audit_logs.

PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS events (
    id              TEXT PRIMARY KEY,
    title           TEXT NOT NULL,
    subtitle        TEXT NOT NULL DEFAULT 'National Consultation 2026',
    location        TEXT NOT NULL DEFAULT 'Guwahati, Assam',
    status          TEXT NOT NULL DEFAULT 'active',
    created_at      REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
    code            TEXT PRIMARY KEY,
    event_id        TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    module_type     TEXT NOT NULL DEFAULT 'pulse', -- 'pulse' | 'roundtable' (Phase 3)
    title           TEXT NOT NULL,
    state_json      TEXT NOT NULL, -- Authoritative live state: active_q_id, status, timer_end, paused, paused_left, results_visible, screen_mode
    settings_json   TEXT NOT NULL, -- require_name, require_state, allow_edit, profanity_filter
    is_simulation   INTEGER NOT NULL DEFAULT 0,
    created_at      REAL NOT NULL,
    updated_at      REAL NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_event ON sessions(event_id, module_type, is_simulation);

CREATE TABLE IF NOT EXISTS participants (
    id              TEXT PRIMARY KEY,
    session_code    TEXT NOT NULL REFERENCES sessions(code) ON DELETE CASCADE,
    display_name    TEXT NOT NULL DEFAULT 'Delegate',
    state_ut        TEXT NOT NULL DEFAULT '',
    institution     TEXT NOT NULL DEFAULT '',
    role            TEXT NOT NULL DEFAULT 'Official',
    is_simulation   INTEGER NOT NULL DEFAULT 0,
    connected_at    REAL NOT NULL,
    last_seen_at    REAL NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_participants_session ON participants(session_code);

CREATE TABLE IF NOT EXISTS pulse_questions (
    id              TEXT PRIMARY KEY,
    session_code    TEXT NOT NULL REFERENCES sessions(code) ON DELETE CASCADE,
    order_index     INTEGER NOT NULL,
    q_type          TEXT NOT NULL, -- single_choice | multiple_choice | word_cloud | open_text | rating | ranking | yes_no
    prompt          TEXT NOT NULL,
    description     TEXT NOT NULL DEFAULT '',
    config_json     TEXT NOT NULL, -- options, max_select, scale_max, max_words, timer_sec, allow_edit, profanity_filter
    status          TEXT NOT NULL DEFAULT 'draft', -- draft | active | paused | closed
    created_at      REAL NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pulse_q_session ON pulse_questions(session_code, order_index);

CREATE TABLE IF NOT EXISTS pulse_responses (
    id              TEXT PRIMARY KEY,
    session_code    TEXT NOT NULL REFERENCES sessions(code) ON DELETE CASCADE,
    question_id     TEXT NOT NULL REFERENCES pulse_questions(id) ON DELETE CASCADE,
    participant_id  TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
    payload_json    TEXT NOT NULL, -- original preserved payload
    normalized_text TEXT NOT NULL DEFAULT '',
    is_hidden       INTEGER NOT NULL DEFAULT 0, -- moderator moderation flag
    is_pinned       INTEGER NOT NULL DEFAULT 0,
    created_at      REAL NOT NULL,
    updated_at      REAL NOT NULL,
    UNIQUE(question_id, participant_id)
);

CREATE INDEX IF NOT EXISTS idx_pulse_r_question ON pulse_responses(question_id, is_hidden);

CREATE TABLE IF NOT EXISTS pulse_ai_reports (
    id              TEXT PRIMARY KEY,
    session_code    TEXT NOT NULL REFERENCES sessions(code) ON DELETE CASCADE,
    question_id     TEXT NOT NULL REFERENCES pulse_questions(id) ON DELETE CASCADE,
    provider        TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'draft', -- draft | published
    report_json     TEXT NOT NULL, -- 7-section structured report + traceability IDs
    edited_by_mod   INTEGER NOT NULL DEFAULT 0,
    created_at      REAL NOT NULL,
    published_at    REAL
);

CREATE INDEX IF NOT EXISTS idx_pulse_ai_q ON pulse_ai_reports(question_id, status);

CREATE TABLE IF NOT EXISTS audit_logs (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    session_code    TEXT NOT NULL DEFAULT '',
    actor_role      TEXT NOT NULL, -- moderator | participant | system
    actor_id        TEXT NOT NULL DEFAULT '',
    action          TEXT NOT NULL,
    detail_json     TEXT NOT NULL DEFAULT '{}',
    created_at      REAL NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_session ON audit_logs(session_code, created_at);
