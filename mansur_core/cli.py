import argparse
import json
import os
import sqlite3
import sys
import subprocess
from pathlib import Path

from . import access, auth, demo, drafts, execution, finance, job, profiles, reports, safety, scheduling, tracking, units
from .storage import DomainError, database, one
from .web import serve as serve_web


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


def claim_for_user(db, job_id, user_id):
    return scheduling.claim(db, job_id, one(db, "SELECT id, name, role, profile_unit_id FROM users WHERE id = ?", user_id))


def claim_and_start_for_user(db, job_id, user_id):
    return scheduling.claim_and_start(db, job_id, one(db, "SELECT id, name, role, profile_unit_id FROM users WHERE id = ?", user_id))


def create_user(db, name, mobile, password, role):
    return auth.register(db, name, "", mobile, password, role)


def change_access(db, user_id, permission, state):
    return access.set_permission(db, user_id, permission, state == "on")


def edit_profile(db, user_id, **fields):
    return profiles.update_unit(db, one(db, "SELECT id, profile_unit_id FROM users WHERE id = ?", user_id),
                                **{key: value for key, value in fields.items() if value is not None})


def show_profile(db, user_id):
    user = one(db, "SELECT id,name,role,profile_unit_id FROM users WHERE id = ?", user_id)
    return profiles.profile(db, user)


def user_overview(db, user_id):
    user = one(db, "SELECT id, role, profile_unit_id FROM users WHERE id = ?", user_id)
    user["permissions"] = access.permissions(db, user)
    return profiles.overview(db, user)


def user_report(db, user_id, dataset, scope, filters=None):
    user = one(db, "SELECT id, role, profile_unit_id FROM users WHERE id = ?", user_id)
    user["permissions"] = access.permissions(db, user)
    return profiles.visible_report(db, user, dataset, filters, scope)


def simulate_mission(db, customer, site, kind, tons, scope, priority):
    created = job.add(db, customer, site, kind, tons, scope, priority)
    issued = job.issue(db, created["id"])
    return {"request": created, "published_document": issued, "operator_marketplace": "visible to eligible operators"}


def parser():
    root = argparse.ArgumentParser(
        prog="mansur", description="Mansur pilot: crane fleet, missions, profiles, reports and demo data",
        epilog="Quick start:\n  mansur demo seed\n  mansur service install\n  mansur update\n  mansur job -h\n  mansur user -h\n\nSample accounts are shown after `mansur demo seed`. `mansur update` pulls main and restarts the system service.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    root.add_argument("--db", default=os.environ.get("MANSUR_DB", "~/.local/share/mansur/units.sqlite3"))
    groups = root.add_subparsers(dest="group", required=True)
    specs = {
        "job": {
            "add": (job.add, ("customer", TEXT), ("site", TEXT), ("kind", TEXT),
                    ("tons", ID), ("scope", TEXT), ("priority", integer(1, 5), 3),
                    ("site_latitude", float, None), ("site_longitude", float, None)),
            "issue": (job.issue, ("job_id", ID)),
            "claim": (claim_for_user, ("job_id", ID), ("user_id", ID)),
            "claim-start": (claim_and_start_for_user, ("job_id", ID), ("user_id", ID)),
            "edit": (job.edit, ("job_id", ID), ("customer", TEXT, None), ("site", TEXT, None),
                     ("kind", TEXT, None), ("tons", ID, None), ("scope", TEXT, None),
                     ("priority", integer(1, 5), None), ("site_latitude", float, argparse.SUPPRESS),
                     ("site_longitude", float, argparse.SUPPRESS)),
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
            "import-source": (drafts.import_source,),
            "complete-draft": (drafts.complete, ("draft_id", ID), ("manager", TEXT),
                               ("mobile", TEXT), ("plate", TEXT), ("kind", TEXT),
                               ("tons", ID), ("color", TEXT), ("notes", str, "")),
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
            "accept": (lambda db, job_id: execution.transition(db, job_id, "accept"), ("job_id", ID)),
            "start": (execution.start, ("job_id", ID), ("note", str, "")),
            "arrive": (lambda db, job_id: execution.transition(db, job_id, "arrive"), ("job_id", ID)),
            "end-work": (lambda db, job_id: execution.transition(db, job_id, "end_work"), ("job_id", ID)),
            "return": (lambda db, job_id: execution.transition(db, job_id, "return"), ("job_id", ID)),
            "update": (execution.update, ("job_id", ID), ("note", TEXT)),
            "finish": (execution.finish, ("job_id", ID), ("amount_irr", integer(0), 0), ("note", str, "")),
            "status": (execution.status, ("job_id", ID)),
            "route": (tracking.route, ("job_id", ID)),
            "list": (execution.mission_list,),
            "gps-source": (tracking.set_source, ("job_id", ID), ("url", str)),
        },
        "finance": {
            "post": (finance.post, ("job_id", ID)),
            "statement": (finance.statement, ("unit_id", ID)),
        },
        "user": {
            "add": (create_user, ("name", TEXT), ("mobile", TEXT), ("password", TEXT),
                    ("role", ("admin", "job_manager", "operator"), "operator")),
            "show": (access.list_users,),
            "promote-admin": (auth.promote_admin, ("mobile", TEXT)),
            "access": (change_access, ("user_id", ID), ("permission", access.PERMISSIONS), ("state", ("on", "off"))),
        },
        "profile": {
            "show": (show_profile, ("user_id", ID)),
            "overview": (user_overview, ("user_id", ID)),
            "report": (user_report, ("user_id", ID), ("dataset", tuple(reports.SOURCES)), ("scope", ("own", "global"), "own")),
            "edit": (edit_profile, ("user_id", ID), ("manager", TEXT, None), ("mobile", TEXT, None),
                     ("plate", TEXT, None), ("kind", TEXT, None), ("tons", ID, None),
                     ("color", TEXT, None), ("notes", str, None)),
        },
        "demo": {"seed": (demo.seed,)},
        "simulate": {
            "mission": (simulate_mission,
                        ("customer", TEXT, "شرکت نمونهٔ سازه"),
                        ("site", TEXT, "پروژهٔ شمال ـ محوطه A"),
                        ("kind", TEXT, "telescopic"), ("tons", ID, 50),
                        ("scope", TEXT, "جابجایی و نصب دستگاه نمونه"),
                        ("priority", integer(1, 5), 4)),
        },
        "safety": {
            "show": (safety.checklist,),
            "update": (safety.update, ("job_id", ID),
                       ("status", ("pending", "reviewed", "needs_attention"), "pending"),
                       ("note", str, "بررسی نمونه")),
        },
        "web": {},
    }
    maps = groups.add_parser("map", help="install the local Razavi Khorasan basemap")
    setup = maps.add_subparsers(dest="action", required=True).add_parser("install")
    setup.add_argument("--source", default="", help="Protomaps archive URL or local path")
    setup.add_argument("--refresh", action="store_true", help="replace the installed map using a recent build")
    setup.set_defaults(install_map=True)
    groups.add_parser("update", help="update Mansur from main and restart its system service").set_defaults(update_project=True)
    service_actions = groups.add_parser("service", help="install or control the Mansur system service")
    service_sub = service_actions.add_subparsers(dest="service_action", required=True)
    service_sub.add_parser("install", help="install, enable and restart the systemd service")
    service_sub.add_parser("restart", help="restart the systemd service")
    service_sub.add_parser("status", help="show the systemd service status")
    for group, commands in specs.items():
        if group == "web":
            actions = groups.add_parser("web", help="run the web dashboard").add_subparsers(dest="action", required=True)
            command = actions.add_parser("start", help="start the dashboard server")
            command.add_argument("--host", default="127.0.0.1")
            command.add_argument("--port", type=integer(1, 65535), default=45678)
            command.add_argument("--base-path", default="")
            command.add_argument("--insecure-http", action="store_true", help="demo use only")
            command.set_defaults(start_web=True)
            continue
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
            if handler is job.edit:
                command.add_argument("--clear-site-coordinates", action="store_true")
            if handler in {reports.report, reports.search, user_report}:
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
    if fields.pop("start_web", False):
        serve_web(fields.get("host", "127.0.0.1"), fields.get("port", 45678), fields.get("db"),
                  not fields.get("insecure_http", False), fields.get("base_path", ""))
        return 0
    if fields.get("install_map"):
        script = Path(__file__).resolve().parent.parent / "scripts" / "install-regional-map.sh"
        return subprocess.call(["bash", str(script), fields["source"], "refresh" if fields["refresh"] else ""])
    project = Path(__file__).resolve().parent.parent
    if fields.pop("update_project", False):
        return subprocess.call(["bash", str(project / "scripts" / "update.sh")])
    if fields.get("group") == "service":
        action = fields["service_action"]
        script = project / "scripts" / "install-service.sh"
        if action == "install":
            return subprocess.call(["bash", str(script)])
        command = ["systemctl", "status" if action == "status" else "restart", "mansur.service"]
        if os.geteuid() != 0:
            command.insert(0, "sudo")
        return subprocess.call(command)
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
