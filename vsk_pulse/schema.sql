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

-- ============================================================================
-- VSK ROUNDTABLE (Phase 3) — 6A Working Groups, Collaboration, AI & Decks
-- ============================================================================

CREATE TABLE IF NOT EXISTS rt_sessions (
    code            TEXT PRIMARY KEY,
    title           TEXT NOT NULL,
    event_name      TEXT NOT NULL DEFAULT 'National Consultation 2026 · Guwahati, Assam',
    stage           TEXT NOT NULL DEFAULT 'setup', -- setup|joining|discussion|consolidation|presentation|reports
    config_json     TEXT NOT NULL DEFAULT '{}',
    state_json      TEXT NOT NULL DEFAULT '{}',
    is_simulation   INTEGER NOT NULL DEFAULT 0,
    created_at      REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS rt_groups (
    id                      TEXT PRIMARY KEY,
    session_code            TEXT NOT NULL REFERENCES rt_sessions(code) ON DELETE CASCADE,
    group_number            INTEGER NOT NULL,
    code                    TEXT NOT NULL, -- G01..G06
    name                    TEXT NOT NULL,
    theme                   TEXT NOT NULL,
    lead_entity             TEXT NOT NULL,
    lead_type               TEXT NOT NULL DEFAULT 'state', -- state | institution
    autonomous_body         TEXT NOT NULL,
    mascot                  TEXT NOT NULL DEFAULT 'attu',
    color                   TEXT NOT NULL DEFAULT '#4057D6',
    challenge_statement     TEXT NOT NULL DEFAULT '',
    states_json             TEXT NOT NULL DEFAULT '[]',
    expected_outputs_json   TEXT NOT NULL DEFAULT '[]',
    larger_questions_json   TEXT NOT NULL DEFAULT '[]',
    interventions_json      TEXT NOT NULL DEFAULT '[]',
    lead_access_code        TEXT NOT NULL,
    primary_coordinator_id  TEXT NOT NULL DEFAULT '',
    backup_coordinator_id   TEXT NOT NULL DEFAULT '',
    current_q_index         INTEGER NOT NULL DEFAULT 0,
    status                  TEXT NOT NULL DEFAULT 'waiting', -- waiting|active|paused|completed|approved
    pres_status             TEXT NOT NULL DEFAULT 'pending', -- pending|ready|approved
    ai_status               TEXT NOT NULL DEFAULT 'idle',    -- idle|queued|running|done|failed
    UNIQUE(session_code, group_number)
);

CREATE INDEX IF NOT EXISTS idx_rt_groups_sess ON rt_groups(session_code, group_number);

CREATE TABLE IF NOT EXISTS rt_questions (
    id                  TEXT PRIMARY KEY,
    session_code        TEXT NOT NULL REFERENCES rt_sessions(code) ON DELETE CASCADE,
    group_number        INTEGER NOT NULL,
    order_index         INTEGER NOT NULL,
    official_id         TEXT NOT NULL,
    prompt              TEXT NOT NULL,
    subquestions_json   TEXT NOT NULL DEFAULT '[]',
    enabled             INTEGER NOT NULL DEFAULT 1,
    status              TEXT NOT NULL DEFAULT 'pending', -- pending|active|paused|closed
    is_modified         INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_rt_q_sess_grp ON rt_questions(session_code, group_number, order_index);

CREATE TABLE IF NOT EXISTS rt_participants (
    id              TEXT PRIMARY KEY,
    session_code    TEXT NOT NULL REFERENCES rt_sessions(code) ON DELETE CASCADE,
    group_number    INTEGER NOT NULL,
    name            TEXT NOT NULL DEFAULT '',
    entity_name     TEXT NOT NULL,
    entity_type     TEXT NOT NULL DEFAULT 'state_ut', -- state_ut|autonomous_body|institution
    role            TEXT NOT NULL DEFAULT 'participant', -- participant|lead_member|coordinator
    lead_authorized INTEGER NOT NULL DEFAULT 0,
    token           TEXT NOT NULL,
    joined_at       REAL NOT NULL,
    last_seen       REAL NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rt_part_sess_grp ON rt_participants(session_code, group_number);

CREATE TABLE IF NOT EXISTS rt_contributions (
    id              TEXT PRIMARY KEY,
    session_code    TEXT NOT NULL REFERENCES rt_sessions(code) ON DELETE CASCADE,
    group_number    INTEGER NOT NULL,
    question_id     TEXT NOT NULL REFERENCES rt_questions(id) ON DELETE CASCADE,
    participant_id  TEXT NOT NULL REFERENCES rt_participants(id) ON DELETE CASCADE,
    entity_name     TEXT NOT NULL,
    text            TEXT NOT NULL,
    client_sub_id   TEXT NOT NULL DEFAULT '',
    status          TEXT NOT NULL DEFAULT 'accepted', -- accepted|hidden|withdrawn
    is_pinned       INTEGER NOT NULL DEFAULT 0,
    priority_rank   INTEGER NOT NULL DEFAULT 0,
    revision_count  INTEGER NOT NULL DEFAULT 0,
    created_at      REAL NOT NULL,
    updated_at      REAL NOT NULL,
    UNIQUE(session_code, participant_id, question_id, client_sub_id)
);

CREATE INDEX IF NOT EXISTS idx_rt_contrib_grp_q ON rt_contributions(session_code, group_number, question_id, status);

CREATE TABLE IF NOT EXISTS rt_contribution_revisions (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    contribution_id TEXT NOT NULL REFERENCES rt_contributions(id) ON DELETE CASCADE,
    prev_text       TEXT NOT NULL,
    new_text        TEXT NOT NULL,
    edited_by       TEXT NOT NULL,
    edited_at       REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS rt_ai_jobs (
    id              TEXT PRIMARY KEY,
    session_code    TEXT NOT NULL REFERENCES rt_sessions(code) ON DELETE CASCADE,
    group_number    INTEGER NOT NULL,
    scope           TEXT NOT NULL, -- question | group
    question_id     TEXT NOT NULL DEFAULT '',
    status          TEXT NOT NULL DEFAULT 'queued', -- queued|running|done|failed
    provider        TEXT NOT NULL DEFAULT '',
    error_msg       TEXT NOT NULL DEFAULT '',
    created_at      REAL NOT NULL,
    finished_at     REAL
);

CREATE INDEX IF NOT EXISTS idx_rt_ai_jobs ON rt_ai_jobs(session_code, group_number, status);

CREATE TABLE IF NOT EXISTS rt_summaries (
    id              TEXT PRIMARY KEY,
    session_code    TEXT NOT NULL REFERENCES rt_sessions(code) ON DELETE CASCADE,
    group_number    INTEGER NOT NULL,
    scope           TEXT NOT NULL, -- question | group
    question_id     TEXT NOT NULL DEFAULT '',
    report_json     TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'draft', -- draft | approved
    approved_by     TEXT NOT NULL DEFAULT '',
    version         INTEGER NOT NULL DEFAULT 1,
    updated_at      REAL NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rt_sum_sess_grp ON rt_summaries(session_code, group_number, scope);

CREATE TABLE IF NOT EXISTS rt_presentations (
    id              TEXT PRIMARY KEY,
    session_code    TEXT NOT NULL REFERENCES rt_sessions(code) ON DELETE CASCADE,
    group_number    INTEGER NOT NULL,
    slides_json     TEXT NOT NULL DEFAULT '[]',
    status          TEXT NOT NULL DEFAULT 'draft', -- draft|approved|published
    approved_by     TEXT NOT NULL DEFAULT '',
    version         INTEGER NOT NULL DEFAULT 1,
    updated_at      REAL NOT NULL,
    UNIQUE(session_code, group_number)
);
