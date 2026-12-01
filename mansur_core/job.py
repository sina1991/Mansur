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


def edit(db, job_id, customer=None, site=None, kind=None, tons=None, scope=None, priority=None):
    current = get(db, job_id)
    if current["state"] != "requested":
        raise DomainError("Only unissued mission requests can be edited.")
    changes = {name: value for name, value in {
        "customer": customer, "site": site, "kind": kind,
        "tons": tons, "scope": scope, "priority": priority,
    }.items() if value is not None}
    if not changes:
        raise DomainError("Supply at least one field to edit.")
    before = {name: current[name] for name in changes}
    setters = ", ".join(f"{name} = ?" for name in changes)
    db.execute(f"UPDATE jobs SET {setters} WHERE id = ?", (*changes.values(), job_id))
    after = {name: value for name, value in changes.items()}
    db.execute(
        "INSERT INTO job_changes(job_id, action, snapshot) VALUES (?, 'edited', ?)",
        (job_id, json.dumps({"before": before, "after": after}, ensure_ascii=False)),
    )
    return get(db, job_id)


def require(db, job_id, state):
    job = get(db, job_id)
    if job["state"] != state:
        raise DomainError(f"Job {job_id} is {job['state']}. Expected {state}.")
    return job


def issue(db, job_id):
    job = require(db, job_id, "requested")
    db.execute("UPDATE jobs SET state = 'issued' WHERE id = ?", (job_id,))
    job["state"] = "issued"
    mission = document(db, job_id, "mission", {**job, "demo_record": True})
    document(db, job_id, "safety", {
        "demo_only": True,
        "status": "pending",
        "review_note": "مقدار پیش‌فرض پایلوت؛ پیش از اجرای واقعی باید بررسی شود.",
        "checklist": [
            {"item": "مدارک جرثقیل", "status": "not_checked"},
            {"item": "بازرسی و نگهداری", "status": "not_checked"},
            {"item": "شرایط ایمنی محل", "status": "not_checked"},
        ],
    })
    return mission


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
