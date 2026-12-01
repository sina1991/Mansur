import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path


class DomainError(Exception):
    pass


@contextmanager
def database(path):
    path = Path(path).expanduser()
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path)
    try:
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys = ON")
        db.execute("BEGIN IMMEDIATE")
        version = db.execute("PRAGMA user_version").fetchone()[0]
        if version == 0:
            legacy = db.execute(
                "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'operators'"
            ).fetchone()
            if legacy:
                raise DomainError("Legacy prototype database. Use a new --db path; the original database is preserved.")
        elif version not in {1, 2, 3, 4, 5, 6, 7, 8}:
            raise DomainError(f"Unsupported database version {version}.")
        if version < 4:
            schema = Path(__file__).with_name("schema.sql").read_text(encoding="utf-8")
            db.executescript("BEGIN IMMEDIATE;\n" + schema + "\nPRAGMA user_version = 4;\nCOMMIT;")
            version = 4
        if version < 5:
            if not db.in_transaction:
                db.execute("BEGIN IMMEDIATE")
            user_columns = {row[1] for row in db.execute("PRAGMA table_info(users)")}
            assignment_columns = {row[1] for row in db.execute("PRAGMA table_info(assignments)")}
            if "role" not in user_columns:
                db.execute("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin','job_manager','operator'))")
            if "profile_unit_id" not in user_columns:
                db.execute("ALTER TABLE users ADD COLUMN profile_unit_id INTEGER REFERENCES units(id)")
            if "operator_user_id" not in assignment_columns:
                db.execute("ALTER TABLE assignments ADD COLUMN operator_user_id INTEGER REFERENCES users(id)")
            db.execute("PRAGMA user_version = 5")
            db.commit()
            version = 5
        if version < 6:
            if not db.in_transaction:
                db.execute("BEGIN IMMEDIATE")
            db.execute("""
                CREATE TABLE IF NOT EXISTS user_permissions (
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    permission TEXT NOT NULL,
                    enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
                    PRIMARY KEY (user_id, permission)
                )
            """)
            db.execute("PRAGMA user_version = 6")
            db.commit()
            version = 6
        if not db.in_transaction:
            db.execute("BEGIN IMMEDIATE")
        with db:
            if version < 7 and db.execute("PRAGMA user_version").fetchone()[0] < 7:
                db.execute("ALTER TABLE jobs ADD COLUMN gps_source_url TEXT")
                db.execute("""
                    CREATE TABLE mission_tracking (
                        job_id INTEGER PRIMARY KEY REFERENCES jobs(id) ON DELETE CASCADE,
                        invite_token TEXT,
                        invite_until INTEGER,
                        phone_hash TEXT,
                        phone_until INTEGER,
                        latitude REAL,
                        longitude REAL,
                        accuracy REAL,
                        received_at INTEGER
                    )
                """)
                db.execute("CREATE INDEX execution_updates_job ON execution_updates(job_id, id)")
                db.execute("PRAGMA user_version = 7")
            if version < 8 and db.execute("PRAGMA user_version").fetchone()[0] < 8:
                db.execute("ALTER TABLE jobs ADD COLUMN site_latitude REAL")
                db.execute("ALTER TABLE jobs ADD COLUMN site_longitude REAL")
                db.execute("""
                    CREATE TABLE mission_track_points (
                        id INTEGER PRIMARY KEY,
                        job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
                        latitude REAL NOT NULL, longitude REAL NOT NULL,
                        accuracy REAL NOT NULL, received_at INTEGER NOT NULL,
                        segment INTEGER NOT NULL
                    )
                """)
                db.execute("CREATE INDEX mission_track_points_job ON mission_track_points(job_id, id)")
                db.execute("ALTER TABLE mission_tracking ADD COLUMN segment INTEGER NOT NULL DEFAULT 0")
                db.execute("PRAGMA user_version = 8")
            yield db
    finally:
        db.close()


def rows(db, sql, *params):
    return [dict(row) for row in db.execute(sql, params)]


def one(db, sql, *params):
    row = db.execute(sql, params).fetchone()
    if row is None:
        raise DomainError("Record not found or resource unavailable.")
    return dict(row)


def document(db, job_id, kind, body):
    db.execute(
        "INSERT INTO documents(job_id, kind, body) VALUES (?, ?, ?)",
        (job_id, kind, json.dumps(body, ensure_ascii=False)),
    )
    return {"job_id": job_id, "kind": kind, "body": body}
