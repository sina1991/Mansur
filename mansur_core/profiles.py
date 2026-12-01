from .auth import normalize_mobile
from .execution import mission_list
from .reports import report, select
from .storage import DomainError, one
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
    missions = mission_list(db, None if global_jobs else own_job_ids(user))
    active = [item for item in missions if item["state"] != "completed"]
    recent = [item for item in missions if item["state"] == "completed"][:2]
    fields = ("id", "customer", "site", "kind", "tons", "scope", "manager", "plate", "phase", "started_at", "finished_at")
    return {
        "active_jobs": [{key: item[key] for key in fields} for item in active],
        "recent_jobs": [{key: item[key] for key in fields} for item in recent],
    }
