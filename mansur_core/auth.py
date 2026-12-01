import hashlib
import hmac
import re
import secrets
import time

from .storage import DomainError, one
from .units import add, plate_key


EMAIL = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
MOBILE = re.compile(r"^(?:09[0-9]{9}|\+[1-9][0-9]{7,14})$")
ROLES = {"admin", "job_manager", "operator"}
ITERATIONS = 120_000
SESSION_SECONDS = 60 * 60 * 24 * 7


def normalize_email(value):
    value = value.strip().casefold()
    if not EMAIL.fullmatch(value):
        raise DomainError("نشانی ایمیل معتبر نیست.")
    return value


def normalize_mobile(value):
    digits = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
    value = value.translate(digits).replace(" ", "").replace("-", "")
    if re.fullmatch(r"9[0-9]{9}", value):
        value = "+98" + value
    if re.fullmatch(r"09[0-9]{9}", value):
        value = "+98" + value[1:]
    if not MOBILE.fullmatch(value):
        raise DomainError("شماره موبایل را با ۱۰ رقم و بدون + یا صفر ابتدایی وارد کنید؛ نمونه: 9151504623.")
    return value


def normalize_signup_mobile(value):
    digits = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
    value = str(value or "").translate(digits)
    if not re.fullmatch(r"9[0-9]{9}", value):
        raise DomainError("شماره موبایل باید دقیقاً ۱۰ رقم و با ۹ شروع شود؛ نمونه: 9151504623.")
    return "+98" + value


def password_hash(password, salt=None):
    password = str(password)
    if len(password) < 4:
        raise DomainError("گذرواژهٔ آزمایشی باید دست‌کم ۴ نویسه باشد.")
    salt = salt or secrets.token_bytes(16)
    derived = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, ITERATIONS)
    return salt.hex(), derived.hex()


def _public_user(db, user_id):
    return one(db, "SELECT id, name, email, mobile, role, profile_unit_id, created_at FROM users WHERE id = ?", user_id)


def register(db, name, email="", mobile="", password="1234", role="operator", *, link_existing=True):
    name = (name or "کاربر نمونه").strip() or "کاربر نمونه"
    mobile = normalize_mobile(mobile)
    role = role if role in ROLES else "operator"
    if not db.execute("SELECT 1 FROM users LIMIT 1").fetchone():
        role = "admin"
    if email and email.strip():
        email = normalize_email(email)
    else:
        email = f"pilot.{mobile.replace('+', '')}@mansur.local"
    salt, digest = password_hash(password)
    profile_unit_id = None
    if role == "operator":
        match = db.execute("SELECT id FROM units WHERE mobile = ? ORDER BY status='active' DESC, id LIMIT 1", (mobile,)).fetchone() if link_existing else None
        if match:
            profile_unit_id = match["id"]
        else:
            while True:
                plate = f"{secrets.randbelow(100):02d} ع {secrets.randbelow(1000):03d} ایران{secrets.randbelow(100):02d}"
                key = plate_key(plate)
                if not db.execute("SELECT 1 FROM units WHERE plate_key=? AND status='active'", (key,)).fetchone():
                    break
            unit = add(db, name, mobile, plate, "telescopic", 50, "زرد", "پروفایل نمونه؛ اطلاعات قابل ویرایش")
            profile_unit_id = unit["id"]
    try:
        cursor = db.execute(
            "INSERT INTO users(name,email,mobile,password_salt,password_hash,role,profile_unit_id) VALUES(?,?,?,?,?,?,?)",
            (name, email, mobile, salt, digest, role, profile_unit_id),
        )
    except Exception as error:
        if "UNIQUE constraint failed" in str(error):
            raise DomainError("این شماره موبایل قبلاً حساب دارد؛ با همان شماره وارد شوید.") from error
        raise
    return _public_user(db, cursor.lastrowid)


def promote_admin(db, mobile):
    mobile = normalize_mobile(mobile)
    user = db.execute("SELECT id FROM users WHERE mobile = ?", (mobile,)).fetchone()
    if user is None:
        raise DomainError("برای این شماره حسابی پیدا نشد. شماره و فایل پایگاه‌داده را بررسی کنید.")
    db.execute("UPDATE users SET role = 'admin' WHERE id = ?", (user["id"],))
    return _public_user(db, user["id"])


def authenticate(db, login, password):
    login = (login or "").strip()
    if "@" in login:
        login = normalize_email(login)
    else:
        login = normalize_mobile(login)
    row = db.execute("SELECT * FROM users WHERE email = ? OR mobile = ?", (login, login)).fetchone()
    if row is None:
        hashlib.pbkdf2_hmac("sha256", str(password).encode(), bytes(16), ITERATIONS)
        raise DomainError("شماره یا گذرواژه درست نیست.")
    actual = hashlib.pbkdf2_hmac("sha256", str(password).encode(), bytes.fromhex(row["password_salt"]), ITERATIONS)
    if not hmac.compare_digest(actual.hex(), row["password_hash"]):
        raise DomainError("شماره یا گذرواژه درست نیست.")
    return _public_user(db, row["id"])


def create_session(db, user_id):
    token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    db.execute(
        "INSERT INTO web_sessions(token_hash, user_id, expires_at) VALUES (?, ?, ?)",
        (token_hash, user_id, int(time.time()) + SESSION_SECONDS),
    )
    return token


def session_user(db, token):
    if not token:
        return None
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    row = db.execute("""
        SELECT u.id, u.name, u.email, u.mobile, u.role, u.profile_unit_id, u.created_at
        FROM web_sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at > ?
    """, (token_hash, int(time.time()))).fetchone()
    return dict(row) if row is not None else None


def revoke_session(db, token):
    if token:
        db.execute("DELETE FROM web_sessions WHERE token_hash = ?", (hashlib.sha256(token.encode()).hexdigest(),))
