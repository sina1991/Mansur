from .storage import DomainError, one, rows


PERMISSIONS = ("units", "jobs", "issue", "chat", "schedule", "safety", "execution", "finance", "reports")
MANAGER_DEFAULTS = {"jobs", "issue", "chat", "schedule", "safety", "execution", "reports"}


def permissions(db, user):
    if user["role"] == "admin":
        return list(PERMISSIONS)
    enabled = dict.fromkeys(MANAGER_DEFAULTS if user["role"] == "job_manager" else (), True)
    enabled.update({
        row["permission"]: bool(row["enabled"])
        for row in rows(db, "SELECT permission, enabled FROM user_permissions WHERE user_id = ?", user["id"])
    })
    return [permission for permission in PERMISSIONS if enabled.get(permission)]


def list_users(db):
    users = rows(db, "SELECT id, name, mobile, role, profile_unit_id, created_at FROM users ORDER BY id")
    for user in users:
        user["permissions"] = permissions(db, user)
    return users


def set_permission(db, user_id, permission, enabled):
    user = one(db, "SELECT id, role FROM users WHERE id = ?", user_id)
    if user["role"] == "admin":
        raise DomainError("دسترسی مدیر سیستم همیشه کامل است.")
    if permission not in PERMISSIONS or type(enabled) is not bool:
        raise DomainError("دسترسی انتخاب‌شده معتبر نیست.")
    db.execute("""
        INSERT INTO user_permissions(user_id, permission, enabled) VALUES (?, ?, ?)
        ON CONFLICT(user_id, permission) DO UPDATE SET enabled = excluded.enabled
    """, (user_id, permission, enabled))
    return {"id": user_id, "permissions": permissions(db, user)}
