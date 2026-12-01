import json
from datetime import datetime
from math import ceil

from . import finance, tracking
from .job import get
from .storage import DomainError, document, one, rows

# These events are the timeline. Free text progress never advances a step.
STAGES = (
    ("accept", "پذیرفته‌شده", "پذیرش مأموریت"),
    ("start", "در مسیر محل کار", "شروع حرکت از گاراژ"),
    ("arrive", "در حال اجرا", "رسیدن به محل و آغاز عملیات"),
    ("end_work", "آمادهٔ بازگشت", "پایان عملیات"),
    ("return", "در مسیر گاراژ", "شروع بازگشت"),
    ("finish", "تکمیل‌شده", "رسیدن به گاراژ و پایان مأموریت"),
)
STAGE_IDS = tuple(stage[0] for stage in STAGES)
STAGE_FILTER = ",".join("?" for _ in STAGE_IDS)
ACTIVE_STATES = ("assigned", "in_progress")


def _stage(value, state):
    if state == "completed":
        return "finish"
    if value in STAGE_IDS:
        return value
    if state == "in_progress":
        return "start"
    return None


def _next(value, state):
    stage = _stage(value, state)
    if state not in ACTIVE_STATES:
        return None
    index = STAGE_IDS.index(stage) + 1 if stage else 0
    return STAGE_IDS[index] if index < len(STAGE_IDS) else None


def _updates(db, job_id):
    return rows(db, "SELECT * FROM execution_updates WHERE job_id = ? ORDER BY id", job_id)


def _record(db, job_id, event, state, note, minutes=None):
    cursor = db.execute(
        "INSERT INTO execution_updates(job_id, event, state, note, work_minutes) VALUES (?, ?, ?, ?, ?)",
        (job_id, event, state, note, minutes),
    )
    return one(db, "SELECT * FROM execution_updates WHERE id = ?", cursor.lastrowid)


def _duration(started_at, ended_at):
    if not started_at or not ended_at:
        return None
    return max(0, int((datetime.fromisoformat(ended_at) - datetime.fromisoformat(started_at)).total_seconds()))


def _stamps(updates):
    timestamps = {}
    for item in updates:
        if item["event"] in STAGE_IDS:
            timestamps.setdefault(item["event"], item["created_at"])
    return timestamps


def transition(db, job_id, action, note="", amount_irr=None):
    if not isinstance(note, str) or len(note) > 2000:
        raise DomainError("متن گزارش حداکثر ۲۰۰۰ نویسه است.")
    job = get(db, job_id)
    updates = _updates(db, job_id)
    timestamps = _stamps(updates)
    if action == "progress":
        if job["state"] != "in_progress" or not note.strip():
            raise DomainError("ثبت گزارش نیاز به مأموریتِ شروع‌شده و متن گزارش دارد.")
        return _record(db, job_id, action, job["state"], note.strip())

    if action not in STAGE_IDS:
        raise DomainError("مرحلهٔ اجرا معتبر نیست.")
    if action in timestamps:
        # A retry returns the original event and leaves the document and ledger intact.
        return next(item for item in updates if item["event"] == action)
    latest = next((item["event"] for item in reversed(updates) if item["event"] in STAGE_IDS), None)
    if action != _next(latest, job["state"]):
        raise DomainError("این مرحله هنوز در دسترس نیست یا مأموریت به پایان رسیده است.")

    if action == "finish":
        if type(amount_irr) is not int or not 0 <= amount_irr <= 2**63 - 1:
            raise DomainError("مبلغ پایان مأموریت را به ریال وارد کنید.")
        assignment = one(db, "SELECT unit_id FROM assignments WHERE job_id = ?", job_id)
        operation_seconds = _duration(timestamps.get("arrive"), timestamps.get("end_work"))
        minutes = max(1, ceil(operation_seconds / 60)) if operation_seconds is not None else None
        db.execute("UPDATE jobs SET state = 'completed' WHERE id = ?", (job_id,))
        event = _record(db, job_id, action, "completed", note, minutes)
        document(db, job_id, "completion", {
            "unit_id": assignment["unit_id"], "work_minutes": minutes,
            "operation_seconds": operation_seconds,
            "mission_seconds": _duration(timestamps.get("start"), event["created_at"]),
            "amount_irr": amount_irr, "work_summary": note,
        })
        finance.post(db, job_id)
        db.execute("DELETE FROM mission_tracking WHERE job_id = ?", (job_id,))
        return event

    state = "assigned" if action == "accept" else "in_progress"
    db.execute("UPDATE jobs SET state = ? WHERE id = ?", (state, job_id))
    event = _record(db, job_id, action, state, note)
    if action == "start":
        tracking.issue_invite(db, job_id)
    return event


def start(db, job_id, note=""):
    return transition(db, job_id, "start", note)


def update(db, job_id, note):
    return transition(db, job_id, "progress", note)


def finish(db, job_id, amount_irr, note=""):
    return transition(db, job_id, "finish", note, amount_irr)


def mission_list(db, scope=None):
    scope_sql, params = scope or ("SELECT job_id FROM assignments", ())
    result = rows(db, f"""
        SELECT j.id, j.state, j.customer, j.site, j.kind, j.tons, j.scope, j.site_latitude, j.site_longitude,
               a.manager, a.plate,
               (SELECT e.created_at FROM execution_updates e
                WHERE e.job_id=j.id AND e.event='start' ORDER BY e.id LIMIT 1) AS started_at,
               (SELECT e.created_at FROM execution_updates e
                WHERE e.job_id=j.id AND e.event='finish' ORDER BY e.id LIMIT 1) AS finished_at,
               (SELECT e.event FROM execution_updates e
                WHERE e.job_id=j.id AND e.event IN ({STAGE_FILTER})
                ORDER BY e.id DESC LIMIT 1) AS latest_event,
               t.latitude, t.longitude, t.accuracy, t.received_at,
               CASE WHEN t.phone_hash IS NOT NULL THEN t.phone_until END AS phone_until
        FROM jobs j
        JOIN assignments a ON a.job_id=j.id
        LEFT JOIN mission_tracking t ON t.job_id=j.id AND j.state='in_progress'
        WHERE j.id IN ({scope_sql}) AND j.state IN ('assigned', 'in_progress', 'completed')
        ORDER BY COALESCE(finished_at, started_at, a.assigned_at) DESC, j.id DESC
    """, *STAGE_IDS, *params)
    for item in result:
        item["phase"] = _stage(item.pop("latest_event"), item["state"])
    return result


def status(db, job_id):
    job = get(db, job_id)
    updates = _updates(db, job_id)
    timestamps = _stamps(updates)
    latest = next((item["event"] for item in reversed(updates) if item["event"] in STAGE_IDS), None)
    completion = db.execute("SELECT body FROM documents WHERE job_id=? AND kind='completion'", (job_id,)).fetchone()
    assignment = db.execute("SELECT manager, plate, assigned_at FROM assignments WHERE job_id=?", (job_id,)).fetchone()
    return {
        "job": job,
        "assignment": dict(assignment) if assignment else None,
        "phase": _stage(latest, job["state"]),
        "next_action": _next(latest, job["state"]),
        "timestamps": timestamps,
        "updates": updates,
        "completion": json.loads(completion["body"]) if completion else None,
    }
