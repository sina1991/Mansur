from .execution import start, transition
from .job import require
from .storage import document, one, rows

CANDIDATES = """
    SELECT u.id AS unit_id, u.manager, u.plate, u.plate_key, u.tons, u.kind, u.notes,
           (SELECT COUNT(*) FROM assignments h JOIN jobs hj ON hj.id = h.job_id
            WHERE h.unit_id = u.id AND hj.state = 'completed') AS completed_jobs
    FROM units u
    WHERE u.status = 'active' AND u.kind = ? AND u.tons >= ?
      AND NOT EXISTS (
          SELECT 1 FROM assignments a JOIN jobs j ON j.id = a.job_id
          WHERE j.state IN ('assigned', 'in_progress')
            AND (a.unit_id = u.id OR a.plate_key = u.plate_key)
      )
"""


def queue(db):
    return rows(db, "SELECT * FROM jobs WHERE state = 'issued' ORDER BY priority DESC, id")


def propose(db, job_id):
    job = require(db, job_id, "issued")
    return rows(db, CANDIDATES + " ORDER BY u.tons, completed_jobs, u.id", job["kind"], job["tons"])


def assign(db, job_id, unit_id):
    job = require(db, job_id, "issued")
    resource = one(db, CANDIDATES + " AND u.id = ?", job["kind"], job["tons"], unit_id)
    operator = db.execute("SELECT id FROM users WHERE profile_unit_id = ? ORDER BY id LIMIT 1", (unit_id,)).fetchone()
    db.execute(
        "INSERT INTO assignments(job_id, unit_id, manager, plate, plate_key, operator_user_id) VALUES (?, ?, ?, ?, ?, ?)",
        (job_id, unit_id, resource["manager"], resource["plate"], resource["plate_key"], operator["id"] if operator else None),
    )
    db.execute("UPDATE jobs SET state = 'assigned' WHERE id = ?", (job_id,))
    return document(db, job_id, "dispatch", {
        "mission_id": job_id, "site": job["site"], "scope": job["scope"], "unit": resource,
    })


def claim(db, job_id, user):
    if user.get("role") != "operator" or not user.get("profile_unit_id"):
        from .storage import DomainError
        raise DomainError("برای انتخاب مأموریت، حساب اپراتور با پروفایل یونیت لازم است.")
    job = require(db, job_id, "issued")
    unit_id = int(user["profile_unit_id"])
    resource = one(db, CANDIDATES + " AND u.id = ?", job["kind"], job["tons"], unit_id)
    db.execute(
        "INSERT INTO assignments(job_id, unit_id, manager, plate, plate_key, operator_user_id) VALUES (?, ?, ?, ?, ?, ?)",
        (job_id, unit_id, resource["manager"], resource["plate"], resource["plate_key"], user["id"]),
    )
    db.execute("UPDATE jobs SET state = 'assigned' WHERE id = ?", (job_id,))
    transition(db, job_id, "accept")
    return document(db, job_id, "dispatch", {
        "mission_id": job_id, "site": job["site"], "scope": job["scope"],
        "unit": resource, "operator": user["name"],
    })


def claim_and_start(db, job_id, user):
    claim(db, job_id, user)
    return start(db, job_id, "اپراتور حرکت از گاراژ را آغاز کرد.")
