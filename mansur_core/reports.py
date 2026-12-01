import json
import re
from datetime import date, datetime, timezone

from .storage import DomainError, rows
from .units import phone, plate_key

SOURCES = {
    "units": ("unit_report", "id"),
    "unit-drafts": ("unit_drafts", "id"),
    "unit-changes": ("unit_changes", "id"),
    "jobs": ("job_report", "id"),
    "job-changes": ("job_changes", "id"),
    "assignments": ("assignment_report", "job_id"),
    "documents": ("document_report", "job_id, kind"),
    "execution": ("execution_report", "id"),
    "finance": ("finance_report", "job_id"),
}
FILTER = re.compile(r"([a-z][a-z0-9_.-]*)(>=|<=|!=|=|>|<|~)(.*)", re.S)
JSON_FIELDS = {"snapshot", "body"}
INTEGER_FIELDS = {
    "id", "unit_id", "job_id", "tons", "priority", "work_minutes", "amount_irr", "balance_irr",
}
OPERATORS = {"=": "=", "!=": "!=", ">": ">", "<": "<", ">=": ">=", "<=": "<="}


def decode(items):
    for item in items:
        for field in JSON_FIELDS.intersection(item):
            item[field] = json.loads(item[field])
    return items


def date_range(value, upper=False):
    if len(value) == 10:
        day = date.fromisoformat(value).isoformat()
        return day + (" 23:59:59" if upper else " 00:00:00")
    stamp = datetime.fromisoformat(value)
    if stamp.tzinfo:
        stamp = stamp.astimezone(timezone.utc).replace(tzinfo=None)
    return stamp.isoformat(sep=" ", timespec="seconds")


def condition(columns, expression):
    match = FILTER.fullmatch(expression)
    if not match:
        raise DomainError(f"Invalid filter: {expression}. Use FIELD=VALUE or FIELD~TEXT.")
    key, comparison, value = match.groups()
    field, separator, path = key.partition(".")
    if field not in columns or (separator and field not in JSON_FIELDS):
        raise DomainError(f"Unknown filter field: {key}. Available fields: {', '.join(sorted(columns))}")
    column = f'"{field}"'
    params = []
    if separator:
        column = f"json_extract({column}, ?)"
        params.append("$." + path)
    if value == "null" and comparison in {"=", "!="}:
        return f"{column} IS {'NOT ' if comparison == '!=' else ''}NULL", params
    if field in {"plate", "plate_key"} and "plate_key" in columns and comparison in {"=", "!="}:
        column, value = '"plate_key"', plate_key(value)
    if field == "mobile" and comparison in {"=", "!="}:
        value = phone(value)
    if comparison == "~":
        return f"instr(lower(CAST({column} AS TEXT)), lower(?)) > 0", [*params, value]
    if field in INTEGER_FIELDS or (separator and path.rsplit(".", 1)[-1] in INTEGER_FIELDS):
        value = int(value)
    if field.endswith("_at") and value:
        if comparison in {"=", "!="} and len(value) == 10:
            predicate = "BETWEEN" if comparison == "=" else "NOT BETWEEN"
            return f"{column} {predicate} ? AND ?", [*params, date_range(value), date_range(value, upper=True)]
        value = date_range(value, upper=comparison in {"<=", ">"})
    return f"{column} {OPERATORS[comparison]} ?", [*params, value]


def select(db, dataset, filters=(), where=(), params=()):
    source, order = SOURCES[dataset]
    cursor = db.execute(f"SELECT * FROM {source} LIMIT 0")
    columns = {field[0] for field in cursor.description}
    clauses = list(where)
    values = list(params)
    for expression in filters:
        clause, bindings = condition(columns, expression)
        clauses.append(clause)
        values.extend(bindings)
    query = f"SELECT * FROM {source}"
    if clauses:
        query += " WHERE " + " AND ".join(clauses)
    return decode(rows(db, query + f" ORDER BY {order}", *values))


def report(db, dataset, filters=None):
    return select(db, dataset, filters or ())


def search(db, status=None, kind=None, min_tons=None, color=None, filters=None):
    expressions = list(filters or ())
    expressions.extend(
        f"{field}{comparison}{value}"
        for field, comparison, value in (
            ("status", "=", status), ("kind", "=", kind),
            ("tons", ">=", min_tons), ("color", "=", color),
        )
        if value is not None
    )
    return select(db, "units", expressions)


def history(db, unit_id=None, plate=None, from_date=None, to_date=None):
    if (unit_id is None) == (plate is None):
        raise DomainError("Supply exactly one of --id or --plate.")
    lower = date_range(from_date) if from_date else None
    upper = date_range(to_date, upper=True) if to_date else None
    if lower and upper and lower > upper:
        raise DomainError("--from must be on or before --to.")
    if plate is None:
        units = select(db, "units", [f"id={unit_id}"])
    else:
        key = plate_key(plate)
        units = select(db, "units", where=(
            """plate_key = ? OR id IN (
               SELECT unit_id FROM unit_changes WHERE plate_key = ?
               UNION SELECT unit_id FROM assignments WHERE plate_key = ?
            )""",
        ), params=(key, key, key))
    results = []
    for unit in units:
        entry = {"unit": unit}
        for dataset, field in (
            ("unit-changes", "changed_at"), ("assignments", "assigned_at"),
            ("documents", "created_at"), ("execution", "created_at"),
            ("finance", "posted_at"),
        ):
            filters = [f"unit_id={unit['id']}"]
            if plate is not None:
                filters.append(f"plate_key={key}")
            if lower:
                filters.append(f"{field}>={lower}")
            if upper:
                filters.append(f"{field}<={upper}")
            entry[dataset] = select(db, dataset, filters)
        if lower or upper:
            if not any(value for name, value in entry.items() if name != "unit"):
                continue
        results.append(entry)
    return results
