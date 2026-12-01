CREATE TABLE IF NOT EXISTS units (
    id INTEGER PRIMARY KEY,
    manager TEXT NOT NULL,
    mobile TEXT NOT NULL,
    plate TEXT NOT NULL,
    plate_key TEXT NOT NULL,
    kind TEXT NOT NULL,
    tons INTEGER NOT NULL CHECK (tons > 0),
    color TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    activated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deactivated_at TEXT,
    reason TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS active_plate ON units(plate_key) WHERE status = 'active';
CREATE TABLE IF NOT EXISTS unit_changes (
    id INTEGER PRIMARY KEY,
    unit_id INTEGER NOT NULL REFERENCES units(id),
    action TEXT NOT NULL,
    plate_key TEXT NOT NULL,
    snapshot TEXT NOT NULL CHECK (json_valid(snapshot)),
    changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS jobs (
    id INTEGER PRIMARY KEY,
    state TEXT NOT NULL DEFAULT 'requested'
        CHECK (state IN ('requested', 'issued', 'assigned', 'in_progress', 'completed')),
    customer TEXT NOT NULL,
    site TEXT NOT NULL,
    kind TEXT NOT NULL,
    tons INTEGER NOT NULL CHECK (tons > 0),
    scope TEXT NOT NULL,
    priority INTEGER NOT NULL CHECK (priority BETWEEN 1 AND 5),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS job_changes (
    id INTEGER PRIMARY KEY,
    job_id INTEGER NOT NULL REFERENCES jobs(id),
    action TEXT NOT NULL,
    snapshot TEXT NOT NULL CHECK (json_valid(snapshot)),
    changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS assignments (
    job_id INTEGER PRIMARY KEY REFERENCES jobs(id),
    unit_id INTEGER NOT NULL REFERENCES units(id),
    operator_user_id INTEGER REFERENCES users(id),
    manager TEXT NOT NULL,
    plate TEXT NOT NULL,
    plate_key TEXT NOT NULL,
    assigned_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS assignments_plate ON assignments(plate_key);
CREATE INDEX IF NOT EXISTS assignments_unit ON assignments(unit_id);
CREATE INDEX IF NOT EXISTS unit_changes_plate ON unit_changes(plate_key, unit_id);
CREATE TABLE IF NOT EXISTS documents (
    job_id INTEGER NOT NULL REFERENCES jobs(id),
    kind TEXT NOT NULL,
    body TEXT NOT NULL CHECK (json_valid(body)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (job_id, kind)
);
CREATE TABLE IF NOT EXISTS execution_updates (
    id INTEGER PRIMARY KEY,
    job_id INTEGER NOT NULL REFERENCES jobs(id),
    event TEXT NOT NULL,
    state TEXT NOT NULL,
    note TEXT NOT NULL,
    work_minutes INTEGER CHECK (work_minutes > 0),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS ledger (
    job_id INTEGER PRIMARY KEY REFERENCES assignments(job_id),
    unit_id INTEGER NOT NULL REFERENCES units(id),
    amount_irr INTEGER NOT NULL CHECK (amount_irr >= 0),
    posted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE VIEW IF NOT EXISTS unit_report AS
SELECT u.*, COALESCE((SELECT SUM(l.amount_irr) FROM ledger l WHERE l.unit_id = u.id), 0) AS balance_irr
FROM units u;

CREATE VIEW IF NOT EXISTS assignment_report AS
SELECT a.*, j.state, j.customer, j.site, j.kind, j.tons, j.scope, j.priority
FROM assignments a JOIN jobs j ON j.id = a.job_id;

CREATE VIEW IF NOT EXISTS job_report AS
SELECT j.*, a.unit_id, a.manager, a.plate, a.plate_key, a.assigned_at
FROM jobs j LEFT JOIN assignments a ON a.job_id = j.id;

CREATE VIEW IF NOT EXISTS document_report AS
SELECT d.*, a.unit_id, a.manager, a.plate, a.plate_key
FROM documents d LEFT JOIN assignments a ON a.job_id = d.job_id;

CREATE VIEW IF NOT EXISTS execution_report AS
SELECT e.*, a.unit_id, a.manager, a.plate, a.plate_key
FROM execution_updates e JOIN assignments a ON a.job_id = e.job_id;

CREATE VIEW IF NOT EXISTS finance_report AS
SELECT l.*, a.manager, a.plate, a.plate_key
FROM ledger l JOIN assignments a ON a.job_id = l.job_id;


CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL COLLATE NOCASE UNIQUE,
    mobile TEXT NOT NULL UNIQUE,
    password_salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'job_manager', 'operator')),
    profile_unit_id INTEGER REFERENCES units(id),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS web_sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS web_sessions_expiry ON web_sessions(expires_at);

CREATE TABLE IF NOT EXISTS unit_drafts (
    id INTEGER PRIMARY KEY,
    source_name TEXT NOT NULL,
    source_row INTEGER NOT NULL,
    excel_row INTEGER NOT NULL,
    source_name_raw TEXT NOT NULL,
    manager TEXT NOT NULL,
    source_spec TEXT,
    source_spec_key TEXT,
    source_tons INTEGER CHECK (source_tons > 0),
    mobile TEXT,
    plate TEXT,
    kind TEXT,
    tons INTEGER CHECK (tons > 0),
    color TEXT,
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'completed')),
    unit_id INTEGER REFERENCES units(id),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at TEXT,
    UNIQUE(source_name, source_row)
);
CREATE INDEX IF NOT EXISTS unit_drafts_source_spec ON unit_drafts(source_spec_key);
