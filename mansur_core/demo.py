from . import auth, job, scheduling, units
from .storage import rows


SAMPLE_USERS = [
    {"name": "مدیر نمونه", "mobile": "09000000001", "role": "admin"},
    {"name": "کارمند B ـ مدیر مأموریت", "mobile": "09000000002", "role": "job_manager"},
    {"name": "کارمند A ـ اپراتور", "mobile": "09000000003", "role": "operator"},
    {"name": "اپراتور دوم", "mobile": "09000000004", "role": "operator"},
]
SAMPLE_PASSWORD = "1234"


def seed(db):
    added_units = []
    if not db.execute("SELECT 1 FROM units LIMIT 1").fetchone():
        for item in [
            ("کارمند A ـ اپراتور", "09000000003", "23 ع 153 ایران42", "telescopic", 50, "زرد", "آمادهٔ مأموریت؛ نمونه"),
            ("اپراتور دوم", "09000000004", "18 ب 204 ایران31", "telescopic", 70, "زرد", "شیفت روز؛ نمونه"),
            ("اپراتور نمونه ۳", "09000000005", "11 الف 092 ایران28", "mobile", 20, "سفید", "اطلاعات فرضی"),
            ("اپراتور نمونه ۴", "09000000006", "44 ج 351 ایران19", "mobile", 200, "نارنجی", "نیازمند بررسی مدارک"),
        ]:
            added_units.append(units.add(db, *item))

    added_users = []
    existing_users = []
    for spec in SAMPLE_USERS:
        mobile = auth.normalize_mobile(spec["mobile"])
        existing = db.execute("SELECT id,name,mobile,role FROM users WHERE mobile = ?", (mobile,)).fetchone()
        if existing:
            existing_users.append(dict(existing))
            continue
        added_users.append(auth.register(db, spec["name"], "", mobile, SAMPLE_PASSWORD, spec["role"]))

    added_jobs = []
    if not db.execute("SELECT 1 FROM jobs LIMIT 1").fetchone():
        requests = [
            ("شرکت نمونهٔ سازه", "پروژهٔ شمال ـ محوطه A", "telescopic", 40, "جابه‌جایی تیر فلزی", 5, "issued"),
            ("کارخانهٔ آزمایشی", "کارگاه شماره ۲", "telescopic", 65, "نصب دستگاه صنعتی", 4, "issued"),
            ("مشتری نمایشی", "انبار مرکزی", "mobile", 18, "بارگیری قطعه", 3, "requested"),
        ]
        for customer, site, kind, tons, scope, priority, initial_state in requests:
            record = job.add(db, customer, site, kind, tons, scope, priority)
            if initial_state == "issued":
                job.issue(db, record["id"])
            added_jobs.append(record)
    return {
        "mode": "demo",
        "created_units": len(added_units),
        "created_users": len(added_users),
        "created_jobs": len(added_jobs),
        "sample_accounts": [
            {"name": item["name"], "mobile": item["mobile"], "role": item["role"], "password": SAMPLE_PASSWORD}
            for item in added_users
        ],
        "existing_accounts": existing_users,
        "units": rows(db, "SELECT id, manager, mobile, kind, tons, status FROM units ORDER BY id"),
        "jobs": rows(db, "SELECT id, customer, site, kind, tons, state FROM jobs ORDER BY id"),
    }
