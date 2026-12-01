import hashlib
import hmac
import re
import secrets
import time

from .storage import DomainError, one


EMAIL = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
MOBILE = re.compile(r"^(?:09[0-9]{9}|\+[1-9][0-9]{7,14})$")
ITERATIONS = 310_000
SESSION_SECONDS = 60 * 60 * 12


def normalize_email(value):
    value = value.strip().casefold()
    if not EMAIL.fullmatch(value):
        raise DomainError("نشانی ایمیل معتبر نیست.")
    return value


def normalize_mobile(value):
    digits = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
    value = value.translate(digits).replace(" ", "").replace("-", "")
    if re.fullmatch(r"09[0-9]{9}", value):
        value = "+98" + value[1:]
    if not MOBILE.fullmatch(value):
        raise DomainError("شماره موبایل معتبر نیست.")
    return value


def password_hash(password, salt=None):
    if len(password) < 12:
        raise DomainError("گذرواژه باید حداقل ۱۲ نویسه باشد.")
    salt = salt or secrets.token_bytes(16)
    derived = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, ITERATIONS)
    return salt.hex(), derived.hex()


def register(db, name, email, mobile, password):
    if db.execute("SELECT 1 FROM users LIMIT 1").fetchone():
        raise DomainError("ثبت‌نام این نصب بسته است. از حساب موجود وارد شوید.")
    name = name.strip()
    if not name:
        raise DomainError("نام را وارد کنید.")
    email = normalize_email(email)
    mobile = normalize_mobile(mobile)
    salt, digest = password_hash(password)
    try:
        cursor = db.execute(
            "INSERT INTO users(name, email, mobile, password_salt, password_hash) VALUES (?, ?, ?, ?, ?)",
            (name, email, mobile, salt, digest),
        )
    except Exception as error:
        if "UNIQUE constraint failed" in str(error):
            raise DomainError("این ایمیل یا شماره موبایل قبلاً ثبت شده است.") from error
        raise
    return one(db, "SELECT id, name, email, mobile, created_at FROM users WHERE id = ?", cursor.lastrowid)


def authenticate(db, login, password):
    login = login.strip()
    if "@" in login:
        login = normalize_email(login)
    else:
        login = normalize_mobile(login)
    row = db.execute("SELECT * FROM users WHERE email = ? OR mobile = ?", (login, login)).fetchone()
    if row is None:
        hashlib.pbkdf2_hmac("sha256", password.encode(), bytes(16), ITERATIONS)
        raise DomainError("اطلاعات ورود نادرست است.")
    actual = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(row["password_salt"]), ITERATIONS)
    if not hmac.compare_digest(actual.hex(), row["password_hash"]):
        raise DomainError("اطلاعات ورود نادرست است.")
    return one(db, "SELECT id, name, email, mobile, created_at FROM users WHERE id = ?", row["id"])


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
        SELECT u.id, u.name, u.email, u.mobile, u.created_at
        FROM web_sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at > ?
    """, (token_hash, int(time.time()))).fetchone()
    if row is None:
        return None
    return dict(row)


def revoke_session(db, token):
    if token:
        db.execute("DELETE FROM web_sessions WHERE token_hash = ?", (hashlib.sha256(token.encode()).hexdigest(),))
