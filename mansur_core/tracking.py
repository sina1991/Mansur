import hashlib
import math
import secrets
import time
from urllib.parse import urlsplit

from .job import get, require
from .storage import DomainError, rows

INVITE_SECONDS = 15 * 60
PHONE_SECONDS = 12 * 60 * 60
STALE_SECONDS = 45


class TrackingDenied(DomainError):
    pass


def set_source(db, job_id, url):
    job = get(db, job_id)
    if job["state"] == "completed":
        raise DomainError("منبع مأموریت تکمیل‌شده قابل تغییر نیست.")
    if not isinstance(url, str):
        raise DomainError("آدرس منبع GPS معتبر نیست.")
    url = url.strip()
    if url:
        parts = urlsplit(url)
        if (len(url) > 2048 or parts.scheme != "https" or not parts.hostname
                or parts.username is not None or parts.query or parts.fragment
                or any(char.isspace() for char in url)):
            raise DomainError("آدرس منبع باید یک URL معتبر HTTPS باشد.")
    db.execute("UPDATE jobs SET gps_source_url = ? WHERE id = ?", (url or None, job_id))
    return {"gps_source_url": url or None}


def issue_invite(db, job_id):
    require(db, job_id, "in_progress")
    invite = secrets.token_urlsafe(24)
    db.execute("""
        INSERT INTO mission_tracking(job_id, invite_token, invite_until) VALUES (?, ?, ?)
        ON CONFLICT(job_id) DO UPDATE SET invite_token = excluded.invite_token,
            invite_until = excluded.invite_until, phone_hash = NULL, phone_until = NULL
    """, (job_id, invite, int(time.time()) + INVITE_SECONDS))
    return status(db, job_id, include_invite=True)


def status(db, job_id, include_invite=False):
    item = db.execute("SELECT * FROM mission_tracking WHERE job_id = ?", (job_id,)).fetchone()
    if not item:
        return {"phone_connected": False, "invite_token": None, "invite_until": None}
    now = int(time.time())
    valid_invite = include_invite and (item["invite_until"] or 0) > now
    return {
        "phone_connected": bool(item["phone_hash"] and item["phone_until"] > now),
        "invite_token": item["invite_token"] if valid_invite else None,
        "invite_until": item["invite_until"] if valid_invite else None,
    }


def _coordinate(data, name, low, high):
    value = data.get(name)
    if type(value) not in (int, float) or not low <= value <= high or not math.isfinite(value):
        raise DomainError("مختصات یا دقت موقعیت معتبر نیست.")
    return value


def phone_request(db, job_id, action, token, data):
    row = db.execute("""
        SELECT t.* FROM mission_tracking t
        JOIN jobs j ON j.id = t.job_id
        WHERE t.job_id = ? AND j.state = 'in_progress'
    """, (job_id,)).fetchone()
    now = int(time.time())
    if not row or not isinstance(token, str) or len(token) != 32 or not token.isascii():
        raise TrackingDenied("لینک یا نشست ارسال موقعیت معتبر نیست.")
    if action == "connect":
        if not row["invite_token"] or row["invite_until"] <= now or not secrets.compare_digest(row["invite_token"], token):
            raise TrackingDenied("QR منقضی شده یا یک گوشی دیگر به آن متصل است.")
        phone_key = secrets.token_urlsafe(24)
        db.execute("""
            UPDATE mission_tracking SET phone_hash = ?, phone_until = ?,
                invite_token = NULL, invite_until = NULL, segment = segment + 1 WHERE job_id = ?
        """, (hashlib.sha256(phone_key.encode()).hexdigest(), now + PHONE_SECONDS, job_id))
        return {"phone_key": phone_key}

    digest = hashlib.sha256(token.encode()).hexdigest()
    if not row["phone_hash"] or row["phone_until"] <= now or not secrets.compare_digest(row["phone_hash"], digest):
        raise TrackingDenied("ارسال موقعیت متوقف شده یا نشست منقضی شده است.")
    if action == "check":
        return {"ok": True}
    if action == "stop":
        db.execute("UPDATE mission_tracking SET phone_hash = NULL, phone_until = NULL WHERE job_id = ?", (job_id,))
    elif action == "position":
        latitude = _coordinate(data, "latitude", -90, 90)
        longitude = _coordinate(data, "longitude", -180, 180)
        accuracy = _coordinate(data, "accuracy", 0, 1_000_000)
        db.execute("""
            UPDATE mission_tracking SET latitude = ?, longitude = ?, accuracy = ?, received_at = ?
            WHERE job_id = ?
        """, (latitude, longitude, accuracy, now, job_id))
        point = db.execute("""
            SELECT latitude, longitude, received_at, segment FROM mission_track_points
            WHERE job_id = ? ORDER BY id DESC LIMIT 1
        """, (job_id,)).fetchone()
        segment = row["segment"]
        if point and point["segment"] == segment and now - point["received_at"] > 120:
            segment += 1
            db.execute("UPDATE mission_tracking SET segment = ? WHERE job_id = ?", (segment, job_id))
        if not point or point["segment"] != segment or now - point["received_at"] >= 15 or (
            now > point["received_at"] and distance_m(point, latitude, longitude) >= 30
        ):
            db.execute("""
                INSERT INTO mission_track_points(job_id, latitude, longitude, accuracy, received_at, segment)
                VALUES (?, ?, ?, ?, ?, ?)
            """, (job_id, latitude, longitude, accuracy, now, segment))
    else:
        raise DomainError("عملیات ارسال موقعیت معتبر نیست.")
    return {"ok": True}



def distance_m(point, latitude, longitude):
    lat, previous_lat = map(math.radians, (latitude, point["latitude"]))
    delta_lon = math.radians(longitude - point["longitude"])
    h = math.sin((lat - previous_lat) / 2)**2 + math.cos(lat) * math.cos(previous_lat) * math.sin(delta_lon / 2)**2
    return 12_742_000 * math.asin(math.sqrt(min(1, h)))


def route(db, job_id, after=0):
    get(db, job_id)
    return rows(db, """
        SELECT id, latitude, longitude, accuracy, received_at, segment
        FROM mission_track_points WHERE job_id = ? AND id > ? ORDER BY id
    """, job_id, after)
