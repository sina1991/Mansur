from .job import get, require
from .storage import document, one, rows


def record(db, job_id, event, state, note, minutes=None):
    db.execute("UPDATE jobs SET state = ? WHERE id = ?", (state, job_id))
    db.execute(
        "INSERT INTO execution_updates(job_id, event, state, note, work_minutes) VALUES (?, ?, ?, ?, ?)",
        (job_id, event, state, note, minutes),
    )
    return {"job_id": job_id, "event": event, "state": state, "note": note}


def start(db, job_id, note):
    require(db, job_id, "assigned")
    return record(db, job_id, "start", "in_progress", note)


def update(db, job_id, note):
    require(db, job_id, "in_progress")
    return record(db, job_id, "progress", "in_progress", note)


def finish(db, job_id, minutes, amount_irr, note):
    require(db, job_id, "in_progress")
    assignment = one(db, "SELECT * FROM assignments WHERE job_id = ?", job_id)
    record(db, job_id, "finish", "completed", note, minutes)
    return document(db, job_id, "completion", {
        "unit_id": assignment["unit_id"], "work_minutes": minutes,
        "amount_irr": amount_irr, "work_summary": note,
    })


def status(db, job_id):
    return {"job": get(db, job_id), "updates": rows(
        db, "SELECT * FROM execution_updates WHERE job_id = ? ORDER BY id", job_id
    )}
