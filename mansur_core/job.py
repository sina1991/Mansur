import json
import math
from .storage import DomainError, document, one, rows


UNSET = object()


def site_coordinates(latitude, longitude):
    if latitude is None and longitude is None:
        return None, None
    for value, limit in ((latitude, 90), (longitude, 180)):
        if type(value) not in (float, int) or not -limit <= value <= limit or not math.isfinite(value):
            raise DomainError("عرض و طول جغرافیایی محل اجرا باید با هم و معتبر باشند.")
    return latitude, longitude


def add(db, customer, site, kind, tons, scope, priority, site_latitude=None, site_longitude=None):
    latitude, longitude = site_coordinates(site_latitude, site_longitude)
    cursor = db.execute(
        """INSERT INTO jobs(customer, site, kind, tons, scope, priority, site_latitude, site_longitude)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        (customer, site, kind, tons, scope, priority, latitude, longitude),
    )
    return get(db, cursor.lastrowid)


def get(db, job_id):
    return one(db, "SELECT * FROM jobs WHERE id = ?", job_id)


def edit(db, job_id, customer=None, site=None, kind=None, tons=None, scope=None, priority=None,
         site_latitude=UNSET, site_longitude=UNSET, clear_site_coordinates=False):
    current = get(db, job_id)
    if current["state"] != "requested":
        raise DomainError("Only unissued mission requests can be edited.")
    changes = {name: value for name, value in {
        "customer": customer, "site": site, "kind": kind,
        "tons": tons, "scope": scope, "priority": priority,
    }.items() if value is not None}
    if clear_site_coordinates:
        changes.update(site_latitude=None, site_longitude=None)
    elif site_latitude is not UNSET or site_longitude is not UNSET:
        latitude, longitude = site_coordinates(site_latitude, site_longitude)
        changes.update(site_latitude=latitude, site_longitude=longitude)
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
