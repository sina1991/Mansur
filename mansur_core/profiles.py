from .auth import normalize_mobile
from .reports import report, select
from .storage import DomainError, one, rows
from .units import edit


DATASET_PERMISSIONS = {
    "units": "units", "unit-drafts": "units", "unit-changes": "units",
    "jobs": "jobs", "job-changes": "jobs", "documents": "jobs",
    "assignments": "schedule", "execution": "execution", "finance": "finance",
}
OWN_DATASETS = tuple(dataset for dataset in DATASET_PERMISSIONS if dataset != "unit-drafts")


def own_job_ids(user):
    return ("SELECT job_id FROM assignments WHERE unit_id = ? AND (operator_user_id = ? OR operator_user_id IS NULL)",
            (user["profile_unit_id"], user["id"]))


def update_unit(db, user, **fields):
    if not user.get("profile_unit_id"):
        raise DomainError("پروفایل اپراتور پیدا نشد.")
    if "mobile" in fields:
        fields["mobile"] = normalize_mobile(fields["mobile"])
    return edit(db, user["profile_unit_id"], **fields)


def profile(db, user):
    unit_id = user.get("profile_unit_id")
    if not unit_id:
        raise DomainError("برای این حساب هنوز پروفایل اپراتور ساخته نشده است.")
    unit = one(db, "SELECT * FROM unit_report WHERE id = ?", unit_id)
    jobs = visible_report(db, user, "jobs", scope="own")[::-1]
    execution = visible_report(db, user, "execution", scope="own")[::-1]
    finance = visible_report(db, user, "finance", scope="own")[::-1]
    return {"unit": unit, "jobs": jobs, "execution": execution, "finance": finance}


def report_options(user):
    permissions = user.get("permissions", [])
    return {
        "own": list(OWN_DATASETS) if user.get("profile_unit_id") else [],
        "global": [dataset for dataset, permission in DATASET_PERMISSIONS.items()
                   if "reports" in permissions and permission in permissions],
    }


def visible_report(db, user, dataset, filters=None, scope="own"):
    if dataset not in report_options(user).get(scope, []):
        raise DomainError("این گزارش در محدودهٔ دسترسی شما نیست.")
    if scope == "global":
        return report(db, dataset, filters)
    if dataset in {"units", "unit-changes"}:
        field = "id" if dataset == "units" else "unit_id"
        return select(db, dataset, filters or (), where=(f"{field} = ?",), params=(user["profile_unit_id"],))
    owned_jobs, params = own_job_ids(user)
    field = "id" if dataset == "jobs" else "job_id"
    return select(db, dataset, filters or (), where=(f"{field} IN ({owned_jobs})",), params=params)


def overview(db, user):
    global_jobs = user["role"] != "operator" and "jobs" in user["permissions"]
    owned_jobs, params = own_job_ids(user)
    condition = "" if global_jobs else f" AND j.id IN ({owned_jobs})"
    if global_jobs:
        params = ()
    active = rows(db, f"""
        SELECT j.id, j.customer, j.site, j.kind, j.tons, j.scope, a.manager, a.plate,
               (SELECT MAX(created_at) FROM execution_updates WHERE job_id=j.id AND event='start') AS started_at
        FROM jobs j JOIN assignments a ON a.job_id=j.id
        WHERE j.state='in_progress'{condition} ORDER BY started_at DESC, j.id DESC
    """, *params)
    recent = rows(db, f"""
        SELECT j.id, j.customer, MAX(e.created_at) AS finished_at
        FROM jobs j LEFT JOIN execution_updates e ON e.job_id=j.id AND e.event='finish'
        WHERE j.state='completed'{condition}
        GROUP BY j.id ORDER BY finished_at DESC, MAX(e.id) DESC, j.id DESC LIMIT 2
    """, *params)
    return {"active_jobs": active, "recent_jobs": recent}
