import json
from pathlib import Path

from . import units
from .storage import DomainError, one, rows


SOURCE = "50-ton-crane-workbook"


def import_source(db):
    source_path = Path(__file__).resolve().parent.parent / "data" / "50_ton_profiles.json"
    source = json.loads(source_path.read_text(encoding="utf-8"))
    inserted = 0
    skipped = 0
    for profile in source["profiles"]:
        exists = db.execute(
            "SELECT id FROM unit_drafts WHERE source_name = ? AND source_row = ?",
            (SOURCE, profile["source_row"]),
        ).fetchone()
        if exists:
            skipped += 1
            continue
        raw_spec = profile["source_spec"]
        key = units.plate_key(raw_spec) if raw_spec else None
        raw_name = profile["raw_name"].strip()
        manager = raw_name
        if profile["source_tons"] is not None:
            manager = manager.replace(f"{profile['source_tons']}تن", "").strip()
        for color in ("آبی", "قرمز", "زرد"):
            manager = manager.replace(color, "").strip()
        db.execute("""
            INSERT INTO unit_drafts(
                source_name, source_row, excel_row, source_name_raw, manager,
                source_spec, source_spec_key, source_tons, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft')
        """, (
            SOURCE, profile["source_row"], profile["excel_row"], raw_name,
            manager, raw_spec, key, profile["source_tons"],
        ))
        inserted += 1
    return {"source": source["source_file"], "imported": inserted, "already_present": skipped}


def list_drafts(db):
    return rows(db, """
        SELECT d.*,
            CASE WHEN d.source_spec_key IS NOT NULL AND (
                SELECT COUNT(*) FROM unit_drafts other
                WHERE other.source_name = d.source_name
                  AND other.source_spec_key = d.source_spec_key
            ) > 1 THEN 1 ELSE 0 END AS possible_duplicate_spec,
            u.status AS unit_status
        FROM unit_drafts d
        LEFT JOIN units u ON u.id = d.unit_id
        ORDER BY d.source_row
    """)


def complete(db, draft_id, manager, mobile, plate, kind, tons, color, notes=""):
    draft = one(db, "SELECT * FROM unit_drafts WHERE id = ?", draft_id)
    if draft["status"] == "completed":
        return one(db, "SELECT * FROM unit_report WHERE id = ?", draft["unit_id"])
    manager = (manager or draft["manager"]).strip()
    kind = (kind or "").strip()
    color = (color or "").strip()
    if not manager or not kind or not color or tons is None:
        raise DomainError("Manager, equipment type, capacity, and color are required to complete a profile.")
    profile_notes = notes.strip()
    source_note = f"Imported from {draft['source_name_raw']} (Excel row {draft['excel_row']})."
    profile_notes = f"{source_note} {profile_notes}".strip()
    created = units.add(db, manager, mobile, plate, kind, int(tons), color, profile_notes)
    db.execute(
        "UPDATE unit_drafts SET status = 'completed', unit_id = ?, completed_at = CURRENT_TIMESTAMP WHERE id = ?",
        (created["id"], draft_id),
    )
    return created
