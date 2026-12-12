CREATE TABLE IF NOT EXISTS pledge_sessions (
    code TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    auto_approve INTEGER NOT NULL DEFAULT 1,
    max_chars INTEGER NOT NULL DEFAULT 1500,
    reading_wpm INTEGER NOT NULL DEFAULT 150,
    min_duration_s INTEGER NOT NULL DEFAULT 8,
    paused INTEGER NOT NULL DEFAULT 0,
    settings_json TEXT NOT NULL DEFAULT '{}',
    created_at REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS pledges (
    id TEXT PRIMARY KEY,
    session_code TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    entity_name TEXT NOT NULL,
    entity_type TEXT NOT NULL DEFAULT 'state_ut',
    author_name TEXT NOT NULL DEFAULT '',
    pledge_text TEXT NOT NULL,
    moderation_status TEXT NOT NULL DEFAULT 'approved',
    display_count INTEGER NOT NULL DEFAULT 0,
    last_displayed_at REAL NOT NULL DEFAULT 0,
    idempotency_key TEXT NOT NULL,
    created_at REAL NOT NULL,
    FOREIGN KEY (session_code) REFERENCES pledge_sessions(code) ON DELETE CASCADE,
    UNIQUE(session_code, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_pledges_session_status ON pledges(session_code, moderation_status, created_at);
CREATE INDEX IF NOT EXISTS idx_pledges_session_entity ON pledges(session_code, entity_id);
