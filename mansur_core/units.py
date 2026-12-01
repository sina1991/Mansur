import json
import re
import unicodedata

from .storage import DomainError, one, rows


DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩يك", "01234567890123456789یک")


def plate_key(value):
    normalized = unicodedata.normalize("NFKC", value).translate(DIGITS)
    key = re.sub(r"[\s\-‐‑–—ـ\u200c\u200e\u200f]+", "", normalized).casefold()
    if not key or not key.isalnum():
        raise DomainError("Enter a plate containing letters or digits.")
    return key


def phone(value):
    value = value.translate(DIGITS)
    if re.fullmatch(r"9[0-9]{9}", value):
        return "+98" + value
    if re.fullmatch(r"09[0-9]{9}", value):
        return "+98" + value[1:]
    if re.fullmatch(r"\+[1-9][0-9]{7,14}", value):
        return value
    raise DomainError("Use an Iranian mobile number or international format.")


def check_plate(db, key, unit_id=None):
    conflict = db.execute(
        "SELECT id FROM units WHERE plate_key = ? AND status = 'active' AND id IS NOT ?",
        (key, unit_id),
    ).fetchone()
    if conflict:
        raise DomainError(f"Plate already belongs to active unit {conflict['id']}. Deactivate it first.")


def get(db, unit_id):
    return one(db, "SELECT * FROM unit_report WHERE id = ?", unit_id)


def log(db, unit_id, action):
    unit = get(db, unit_id)
    db.execute(
        "INSERT INTO unit_changes(unit_id, action, plate_key, snapshot) VALUES (?, ?, ?, ?)",
        (unit_id, action, unit["plate_key"], json.dumps(unit, ensure_ascii=False)),
    )
    return unit


def add(db, manager, mobile, plate, kind, tons, color, notes=""):
    key = plate_key(plate)
    check_plate(db, key)
    cursor = db.execute(
        "INSERT INTO units(manager, mobile, plate, plate_key, kind, tons, color, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (manager, phone(mobile), plate, key, kind, tons, color, notes),
    )
    return log(db, cursor.lastrowid, "added")


def edit(db, unit_id, manager=None, mobile=None, plate=None, kind=None, tons=None, color=None, notes=None):
    unit = get(db, unit_id)
    changes = {name: value for name, value in {
        "manager": manager, "mobile": mobile, "plate": plate, "kind": kind, "tons": tons, "color": color, "notes": notes,
    }.items() if value is not None}
    if not changes:
        raise DomainError("Supply at least one field to edit.")
    if mobile is not None:
        changes["mobile"] = phone(mobile)
    if plate is not None:
        changes["plate_key"] = plate_key(plate)
        if unit["status"] == "active":
            check_plate(db, changes["plate_key"], unit_id)
    setters = ", ".join(f"{name} = ?" for name in changes)
    db.execute(f"UPDATE units SET {setters} WHERE id = ?", (*changes.values(), unit_id))
    return log(db, unit_id, "edited")


def activate(db, unit_id):
    unit = get(db, unit_id)
    if unit["status"] == "active":
        return unit
    check_plate(db, unit["plate_key"], unit_id)
    db.execute("""
        UPDATE units SET status = 'active', activated_at = CURRENT_TIMESTAMP,
            deactivated_at = NULL, reason = NULL WHERE id = ?
    """, (unit_id,))
    return log(db, unit_id, "activated")


def deactivate(db, unit_id, reason):
    unit = get(db, unit_id)
    if unit["status"] == "inactive":
        return unit
    db.execute("""
        UPDATE units SET status = 'inactive', deactivated_at = CURRENT_TIMESTAMP, reason = ? WHERE id = ?
    """, (reason, unit_id))
    return log(db, unit_id, "deactivated")


def show(db, unit_id=None):
    if unit_id is not None:
        return get(db, unit_id)
    return rows(db, "SELECT * FROM unit_report WHERE status = 'active' ORDER BY id")
