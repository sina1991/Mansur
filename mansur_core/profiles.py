from .reports import report
from .storage import DomainError, one, rows


def profile(db, user):
    unit_id = user.get("profile_unit_id")
    if not unit_id:
        raise DomainError("برای این حساب هنوز پروفایل اپراتور ساخته نشده است.")
    unit = one(db, "SELECT * FROM unit_report WHERE id = ?", unit_id)
    jobs = rows(db, """
        SELECT j.*, a.manager, a.plate, a.assigned_at
        FROM jobs j JOIN assignments a ON a.job_id = j.id
        WHERE a.unit_id = ? ORDER BY j.id DESC
    """, unit_id)
    execution = rows(db, "SELECT * FROM execution_report WHERE unit_id = ? ORDER BY id DESC", unit_id)
    finance = rows(db, "SELECT * FROM finance_report WHERE unit_id = ? ORDER BY job_id DESC", unit_id)
    return {"unit": unit, "jobs": jobs, "execution": execution, "finance": finance}


def visible_report(db, user, dataset, filters=None):
    if user.get("role") != "operator":
        return report(db, dataset, filters)
    unit_id = user.get("profile_unit_id")
    if not unit_id:
        raise DomainError("پروفایل اپراتور پیدا نشد.")
    allowed = {
        "units": ("id",), "unit-changes": ("unit_id",), "jobs": ("unit_id",),
        "assignments": ("unit_id",), "documents": ("unit_id",),
        "execution": ("unit_id",), "finance": ("unit_id",),
    }
    if dataset not in allowed:
        raise DomainError("این گزارش برای نقش اپراتور در دسترس نیست.")
    return report(db, dataset, [*(filters or []), f"{allowed[dataset][0]}={unit_id}"])
