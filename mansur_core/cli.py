import argparse
import json
import os
import sqlite3
import sys

from . import drafts, execution, finance, job, reports, scheduling, units
from .storage import DomainError, database


def integer(minimum, maximum=2**63 - 1):
    def parse(value):
        number = int(value)
        if not minimum <= number <= maximum:
            raise argparse.ArgumentTypeError(f"Expected an integer between {minimum} and {maximum}.")
        return number
    return parse


def nonempty(value):
    if not value.strip():
        raise argparse.ArgumentTypeError("Expected non-empty text.")
    return value.strip()


ID = integer(1)
TEXT = nonempty


def finish_and_post(db, **fields):
    completion = execution.finish(db, **fields)
    return {"completion": completion, "ledger": finance.post(db, fields["job_id"])}


def parser():
    root = argparse.ArgumentParser(prog="mansur", description="Crane mission management CLI")
    root.add_argument("--db", default=os.environ.get("MANSUR_DB", "~/.local/share/mansur/units.sqlite3"))
    groups = root.add_subparsers(dest="group", required=True)
    specs = {
        "job": {
            "add": (job.add, ("customer", TEXT), ("site", TEXT), ("kind", TEXT),
                    ("tons", ID), ("scope", TEXT), ("priority", integer(1, 5), 3)),
            "issue": (job.issue, ("job_id", ID)),
            "show": (job.show, ("job_id", ID, None)),
        },
        "unit": {
            "add": (units.add, ("manager", TEXT), ("mobile", TEXT), ("plate", TEXT),
                    ("kind", TEXT), ("tons", ID), ("color", TEXT), ("notes", str, "")),
            "show": (units.show, ("unit_id", ID, None)),
            "edit": (units.edit, ("unit_id", ID), ("manager", TEXT, None), ("mobile", TEXT, None),
                     ("plate", TEXT, None), ("kind", TEXT, None), ("tons", ID, None),
                     ("color", TEXT, None), ("notes", str, None)),
            "activate": (units.activate, ("unit_id", ID)),
            "deactivate": (units.deactivate, ("unit_id", ID), ("reason", TEXT)),
            "search": (reports.search, ("status", ("active", "inactive"), None),
                       ("kind", TEXT, None), ("min_tons", ID, None), ("color", TEXT, None)),
            "history": (reports.history, ("unit_id", ID, None), ("plate", TEXT, None),
                        ("from_date", TEXT, None), ("to_date", TEXT, None)),
        },
        "report": {
            "show": (reports.report, ("dataset", tuple(reports.SOURCES))),
        },
        "schedule": {
            "queue": (scheduling.queue,),
            "propose": (scheduling.propose, ("job_id", ID)),
            "assign": (scheduling.assign, ("job_id", ID), ("unit_id", ID)),
        },
        "execution": {
            "start": (execution.start, ("job_id", ID), ("note", TEXT, "Started")),
            "update": (execution.update, ("job_id", ID), ("note", TEXT)),
            "finish": (finish_and_post, ("job_id", ID), ("minutes", ID),
                       ("amount_irr", integer(0)), ("note", TEXT)),
            "status": (execution.status, ("job_id", ID)),
        },
        "finance": {
            "post": (finance.post, ("job_id", ID)),
            "statement": (finance.statement, ("unit_id", ID)),
        },
    }
    for group, commands in specs.items():
        actions = groups.add_parser(group).add_subparsers(dest="action", required=True)
        for action, (handler, *fields) in commands.items():
            command = actions.add_parser(action)
            command.set_defaults(handler=handler)
            for name, converter, *default in fields:
                options = {"choices": converter} if isinstance(converter, tuple) else {"type": converter}
                if default:
                    options["default"] = default[0]
                else:
                    options["required"] = True
                flags = ["--" + name.replace("_", "-")]
                if name == "unit_id":
                    flags.append("--id")
                if name in {"from_date", "to_date"}:
                    flags.append("--" + name.split("_")[0])
                command.add_argument(*flags, dest=name, **options)
            if handler in {reports.report, reports.search}:
                command.add_argument("--filter", dest="filters", action="append", metavar="FIELD=VALUE")
    return root


def normalize(argv):
    args = list(argv)
    normalized = []
    index = 0
    while index < len(args):
        value = args[index]
        if value == "-" and index + 1 < len(args):
            # Accept the spaced form shown in shell examples: "mansur - unit".
            normalized.append(args[index + 1].lstrip("-"))
            index += 2
            continue
        if value.startswith("-") and not value.startswith("--") and value != "-h":
            value = value[1:]
        normalized.append(value)
        index += 1
    return normalized


def main():
    arguments = normalize(sys.argv[1:])
    if not arguments:
        parser().print_help()
        return 0
    fields = vars(parser().parse_args(arguments))
    handler = fields.pop("handler")
    path = fields.pop("db")
    del fields["group"], fields["action"]
    try:
        with database(path) as db:
            result = handler(db, **fields)
    except (DomainError, sqlite3.Error, OSError, ValueError) as error:
        print(f"Error: {error}", file=sys.stderr)
        return 1
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0
