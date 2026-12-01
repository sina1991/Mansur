import json
from .storage import DomainError, document, one, rows


def add(db, customer, site, kind, tons, scope, priority):
    cursor = db.execute(
        "INSERT INTO jobs(customer, site, kind, tons, scope, priority) VALUES (?, ?, ?, ?, ?, ?)",
        (customer, site, kind, tons, scope, priority),
    )
    return get(db, cursor.lastrowid)


def get(db, job_id):
    return one(db, "SELECT * FROM jobs WHERE id = ?", job_id)


def require(db, job_id, state):
    job = get(db, job_id)
    if job["state"] != state:
        raise DomainError(f"Job {job_id} is {job['state']}. Expected {state}.")
    return job


def issue(db, job_id):
    job = require(db, job_id, "requested")
    db.execute("UPDATE jobs SET state = 'issued' WHERE id = ?", (job_id,))
    job["state"] = "issued"
    return document(db, job_id, "mission", job)


def show(db, job_id=None):
    if job_id is None:
        return rows(db, "SELECT * FROM jobs ORDER BY priority DESC, id")
    result = get(db, job_id)
    result["assignment"] = next(iter(rows(db, "SELECT * FROM assignments WHERE job_id = ?", job_id)), None)
    result["documents"] = rows(
        db, "SELECT kind, body, created_at FROM documents WHERE job_id = ? ORDER BY rowid", job_id
    )
    for item in result["documents"]:
        item["body"] = json.loads(item["body"])
    result["updates"] = rows(db, "SELECT * FROM execution_updates WHERE job_id = ? ORDER BY id", job_id)
    return result
