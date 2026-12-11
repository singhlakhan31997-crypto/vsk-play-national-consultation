-- VSK PLAY — Roundtable 2.0 SQLite WAL Schema

CREATE TABLE IF NOT EXISTS rt2_sessions (
    code TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',          -- draft | joining | active | review | closed | presentation | completed
    collect_name INTEGER NOT NULL DEFAULT 0,       -- 0 = hidden, 1 = shown
    voice_enabled INTEGER NOT NULL DEFAULT 1,
    allow_edit INTEGER NOT NULL DEFAULT 1,
    joining_open INTEGER NOT NULL DEFAULT 1,
    submissions_open INTEGER NOT NULL DEFAULT 1,
    show_qr INTEGER NOT NULL DEFAULT 1,
    display_mode TEXT NOT NULL DEFAULT 'joining',  -- joining | progress | presentation
    active_pres_group INTEGER NOT NULL DEFAULT 1,
    active_slide_idx INTEGER NOT NULL DEFAULT 0,
    presenter_code TEXT NOT NULL DEFAULT '',
    presenter_group INTEGER NOT NULL DEFAULT 1,
    mod_key TEXT NOT NULL DEFAULT 'vsk2026',
    config_json TEXT NOT NULL DEFAULT '{}',
    created_at REAL NOT NULL,
    updated_at REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS rt2_groups (
    session_code TEXT NOT NULL,
    group_num INTEGER NOT NULL,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    lead_entity TEXT NOT NULL,
    supporting_body TEXT NOT NULL,
    theme TEXT NOT NULL DEFAULT '',
    coordinator_token TEXT NOT NULL,
    entities_json TEXT NOT NULL DEFAULT '[]',
    questions_json TEXT NOT NULL DEFAULT '[]',
    coord_last_seen REAL NOT NULL DEFAULT 0,
    PRIMARY KEY (session_code, group_num)
);

CREATE TABLE IF NOT EXISTS rt2_participants (
    id TEXT PRIMARY KEY,
    session_code TEXT NOT NULL,
    group_num INTEGER NOT NULL,
    entity_name TEXT NOT NULL,
    entity_type TEXT NOT NULL DEFAULT 'state_ut',
    organisation TEXT NOT NULL DEFAULT '',
    display_name TEXT NOT NULL DEFAULT '',
    token TEXT NOT NULL,
    submitted_all INTEGER NOT NULL DEFAULT 0,
    joined_at REAL NOT NULL,
    last_seen REAL NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rt2_part_session ON rt2_participants(session_code, group_num);

CREATE TABLE IF NOT EXISTS rt2_suggestions (
    id TEXT PRIMARY KEY,
    client_uuid TEXT NOT NULL,
    session_code TEXT NOT NULL,
    group_num INTEGER NOT NULL,
    participant_id TEXT NOT NULL,
    question_id TEXT NOT NULL,
    question_order INTEGER NOT NULL,
    original_text TEXT NOT NULL,
    refined_text TEXT NOT NULL DEFAULT '',
    revision_history_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'new',            -- new | reviewed | excluded
    is_pinned INTEGER NOT NULL DEFAULT 0,
    is_duplicate INTEGER NOT NULL DEFAULT 0,
    is_submitted INTEGER NOT NULL DEFAULT 0,       -- 0 = auto-saved draft, 1 = final submitted
    lang TEXT NOT NULL DEFAULT 'en',
    created_at REAL NOT NULL,
    updated_at REAL NOT NULL,
    UNIQUE(session_code, client_uuid)
);

CREATE INDEX IF NOT EXISTS idx_rt2_sugg_group ON rt2_suggestions(session_code, group_num, question_id);
CREATE INDEX IF NOT EXISTS idx_rt2_sugg_part ON rt2_suggestions(session_code, participant_id);

CREATE TABLE IF NOT EXISTS rt2_presentations (
    session_code TEXT NOT NULL,
    group_num INTEGER NOT NULL,
    filename TEXT NOT NULL DEFAULT '',
    file_type TEXT NOT NULL DEFAULT '',            -- pdf | pptx
    original_path TEXT NOT NULL DEFAULT '',
    slide_count INTEGER NOT NULL DEFAULT 0,
    slides_json TEXT NOT NULL DEFAULT '[]',        -- list of /rt2_slides/... URLs
    status TEXT NOT NULL DEFAULT 'awaiting',       -- awaiting | under_review | ready | published
    uploaded_at REAL NOT NULL DEFAULT 0,
    PRIMARY KEY (session_code, group_num)
);

CREATE TABLE IF NOT EXISTS rt2_question_versions (
    id TEXT PRIMARY KEY,
    session_code TEXT NOT NULL,
    group_num INTEGER NOT NULL,
    version_num INTEGER NOT NULL,
    source TEXT NOT NULL DEFAULT 'manual',         -- seed | manual | doc_import | restore
    note TEXT NOT NULL DEFAULT '',
    questions_json TEXT NOT NULL,
    created_at REAL NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rt2_qver ON rt2_question_versions(session_code, group_num, version_num);

CREATE TABLE IF NOT EXISTS rt2_events (
    id TEXT PRIMARY KEY,
    session_code TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'info',
    message TEXT NOT NULL,
    created_at REAL NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rt2_events ON rt2_events(session_code, created_at);

CREATE TABLE IF NOT EXISTS rt2_master_groups (
    group_num INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    lead_entity TEXT NOT NULL,
    supporting_body TEXT NOT NULL,
    theme TEXT NOT NULL DEFAULT '',
    questions_json TEXT NOT NULL,
    updated_at REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS rt2_master_versions (
    id TEXT PRIMARY KEY,
    group_num INTEGER NOT NULL,
    version_num INTEGER NOT NULL,
    source TEXT NOT NULL DEFAULT 'manual',
    note TEXT NOT NULL DEFAULT '',
    questions_json TEXT NOT NULL,
    created_at REAL NOT NULL
);
