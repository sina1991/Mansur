import json

from .storage import DomainError, rows


def checklist(db):
    return rows(db, """
        SELECT d.job_id,j.customer,j.site,j.state AS job_state,d.body,d.created_at
        FROM documents d JOIN jobs j ON j.id=d.job_id WHERE d.kind='safety' ORDER BY d.job_id DESC
    """)


def update(db, job_id, status, note):
    if status not in {"pending", "reviewed", "needs_attention"}:
        raise DomainError("وضعیت بررسی باید pending، reviewed یا needs_attention باشد.")
    row = db.execute("SELECT body FROM documents WHERE job_id=? AND kind='safety'", (job_id,)).fetchone()
    if not row:
        raise DomainError("برای این مأموریت برگهٔ بررسی نمونه وجود ندارد.")
    body = json.loads(row["body"])
    body.update({"status": status, "review_note": note or "", "demo_only": True})
    db.execute("UPDATE documents SET body=? WHERE job_id=? AND kind='safety'", (json.dumps(body, ensure_ascii=False), job_id))
    return {"job_id": job_id, **body}
