import json

from .job import require
from .storage import one, rows
from .units import get


def post(db, job_id):
    require(db, job_id, "completed")
    report = one(db, "SELECT body FROM documents WHERE job_id = ? AND kind = 'completion'", job_id)
    body = json.loads(report["body"])
    db.execute(
        """INSERT INTO ledger(job_id, unit_id, amount_irr) VALUES (?, ?, ?)
           ON CONFLICT(job_id) DO NOTHING""",
        (job_id, body["unit_id"], body["amount_irr"]),
    )
    return one(db, "SELECT * FROM ledger WHERE job_id = ?", job_id)


def statement(db, unit_id):
    unit = get(db, unit_id)
    entries = rows(db, "SELECT * FROM finance_report WHERE unit_id = ? ORDER BY job_id", unit_id)
    return {
        "unit_id": unit_id, "manager": unit["manager"], "entries": entries,
        "balance_irr": unit["balance_irr"],
    }
