import argparse
import html
import http.cookies
import json
import secrets
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from . import auth, demo, drafts, execution, finance, job, profiles, reports, safety, scheduling, units
from .storage import DomainError, database, one, rows
import sqlite3


COOKIE_SESSION = "mansur_session"
COOKIE_CSRF = "mansur_csrf"
PAGE = Path(__file__).resolve().parent.parent / "web" / "index.html"
STYLE = Path(__file__).resolve().parent.parent / "web" / "style.css"
DASHBOARD = Path(__file__).resolve().parent.parent / "web" / "dashboard.html"
SCRIPT = Path(__file__).resolve().parent.parent / "web" / "dashboard.js"
ASSETS = Path(__file__).resolve().parent.parent / "web" / "assets"


def render_page(user=None, message=None, register_mode=False, csrf="", base_path=""):
    template = PAGE.read_text(encoding="utf-8")
    def json_for_script(value):
        return json.dumps(value, ensure_ascii=False).replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")

    replacements = {
        "{{csrf}}": html.escape(csrf, quote=True),
        "{{user_json}}": json_for_script(user) if user else "null",
        "{{message_json}}": json_for_script(message) if message else "null",
        "{{register_mode}}": "true" if register_mode else "false",
        'href="/style.css"': f'href="{base_path}/style.css"',
        'action="/auth"': f'action="{base_path}/auth"',
        'action="/logout"': f'action="{base_path}/logout"',
    }
    for marker, value in replacements.items():
        template = template.replace(marker, value)
    return template.encode("utf-8")


def render_dashboard(user, csrf, base_path=""):
    template = DASHBOARD.read_text(encoding="utf-8")
    template = template.replace("{{csrf}}", html.escape(csrf, quote=True))
    template = template.replace("{{user_json}}", json.dumps(user, ensure_ascii=False).replace("<", "\\u003c"))
    template = template.replace('href="/style.css"', f'href="{base_path}/style.css"')
    template = template.replace('src="/dashboard.js"', f'src="{base_path}/dashboard.js"')
    template = template.replace('action="/logout"', f'action="{base_path}/logout"')
    template = template.replace('<body class="dashboard-body">', '<body class="dashboard-body" data-user="' + html.escape(user["name"], quote=True) + '" data-role="' + html.escape(user.get("role", "operator"), quote=True) + '" data-unit="' + html.escape(str(user.get("profile_unit_id") or ""), quote=True) + '">')
    return template.encode("utf-8")


def serve(host="127.0.0.1", port=45678, db_path=None, secure_cookies=True, base_path=""):
    if db_path is None:
        import os
        db_path = os.environ.get("MANSUR_DB", "~/.local/share/mansur/units.sqlite3")

    base_path = base_path.rstrip("/")
    if base_path and not base_path.startswith("/"):
        raise ValueError("Base path must start with slash.")

    class Handler(BaseHTTPRequestHandler):
        server_version = "MansurWeb/0.1"
        sys_version = ""

        def log_message(self, format_string, *args):
            pass

        def cookies(self):
            jar = http.cookies.SimpleCookie()
            try:
                jar.load(self.headers.get("Cookie", ""))
            except http.cookies.CookieError:
                return {}
            return {name: morsel.value for name, morsel in jar.items()}

        def send(self, status, body, content_type, extra_headers=()):
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
            self.send_header("X-Frame-Options", "DENY")
            self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'")
            self.send_header("Cache-Control", "no-store")
            for name, value in extra_headers:
                self.send_header(name, value)
            self.end_headers()
            self.wfile.write(body)

        def cookie_header(self, name, value, http_only=True, max_age=None):
            cookie_path = (base_path or "") + "/"
            fields = [f"{name}={value}", f"Path={cookie_path}", "SameSite=Strict"]
            if http_only:
                fields.append("HttpOnly")
            if secure_cookies:
                fields.append("Secure")
            if max_age is not None:
                fields.append(f"Max-Age={max_age}")
            return "; ".join(fields)

        def page(self, user=None, message=None, register_mode=False, csrf=None, extra=()):
            csrf = csrf or secrets.token_urlsafe(24)
            headers = list(extra)
            headers.append(("Set-Cookie", self.cookie_header(COOKIE_CSRF, csrf, http_only=False, max_age=3600)))
            self.send(200, render_page(user, message, register_mode, csrf, base_path), "text/html; charset=utf-8", headers)

        def do_GET(self):
            request_path = urlsplit(self.path).path
            path = request_path.removeprefix(base_path) if base_path and request_path.startswith(base_path) else request_path
            if path in {"/style.css", "/dashboard.js"} or path.startswith("/assets/"):
                try:
                    if path == "/style.css":
                        content = STYLE.read_bytes()
                    elif path == "/dashboard.js":
                        content = SCRIPT.read_bytes()
                    else:
                        asset_name = path.removeprefix("/assets/")
                        if asset_name not in {"crane-50.svg", "crane-70.svg", "crane-80.svg", "crane-unknown.svg"}:
                            raise OSError("Unknown asset")
                        content = (ASSETS / asset_name).read_bytes()
                except OSError:
                    self.send(404, b"Not found", "text/plain; charset=utf-8")
                    return
                content_type = "text/css; charset=utf-8" if path == "/style.css" else (
                    "text/javascript; charset=utf-8" if path == "/dashboard.js" else "image/svg+xml"
                )
                self.send(200, content, content_type)
                return
            cookie = self.cookies()
            with database(db_path) as db:
                user = auth.session_user(db, cookie.get(COOKIE_SESSION))
                if path.startswith("/api/"):
                    if not user:
                        self.json_response(401, {"error": "برای ادامه وارد شوید."})
                    else:
                        try:
                            self.do_GET_api(path, parse_qs(urlsplit(self.path).query), db, user)
                        except (DomainError, ValueError, TypeError, KeyError, sqlite3.Error) as error:
                            self.json_response(400, {"error": str(error)})
                    return
            if path != "/":
                self.send(404, b"Not found", "text/plain; charset=utf-8")
                return
            csrf = cookie.get(COOKIE_CSRF) or secrets.token_urlsafe(24)
            if user:
                self.send(200, render_dashboard(user, csrf, base_path), "text/html; charset=utf-8",
                          (("Set-Cookie", self.cookie_header(COOKIE_CSRF, csrf, http_only=False, max_age=3600)),))
            else:
                self.page(csrf=csrf)

        def json_response(self, status, value):
            body = json.dumps(value, ensure_ascii=False).encode("utf-8")
            self.send(status, body, "application/json; charset=utf-8")

        def require_role(self, user, *roles):
            if user.get("role") not in roles:
                raise DomainError("این بخش برای نقش کاربری شما فعال نیست.")

        def do_GET_api(self, path, query, db, user):
            if path == "/api/overview":
                role = user.get("role")
                unit_id = user.get("profile_unit_id")
                if role == "operator":
                    available = 0
                    if unit_id:
                        for open_job in scheduling.queue(db):
                            candidates = scheduling.propose(db, open_job["id"])
                            available += any(candidate["unit_id"] == unit_id for candidate in candidates)
                    self.json_response(200, {
                        "units": 1 if unit_id else 0,
                        "open_jobs": available,
                        "in_progress": db.execute("SELECT COUNT(*) FROM jobs j JOIN assignments a ON a.job_id=j.id WHERE a.unit_id=? AND j.state='in_progress'", (unit_id,)).fetchone()[0] if unit_id else 0,
                        "balance_irr": db.execute("SELECT COALESCE(SUM(amount_irr),0) FROM ledger WHERE unit_id=?", (unit_id,)).fetchone()[0] if unit_id else 0,
                        "recent_jobs": rows(db, "SELECT j.*,a.manager,a.plate FROM jobs j JOIN assignments a ON a.job_id=j.id WHERE a.unit_id=? ORDER BY j.id DESC LIMIT 8", unit_id) if unit_id else [],
                    })
                    return
                self.json_response(200, {
                    "units": db.execute("SELECT COUNT(*) FROM units WHERE status='active'").fetchone()[0],
                    "open_jobs": db.execute("SELECT COUNT(*) FROM jobs WHERE state NOT IN ('completed')").fetchone()[0],
                    "in_progress": db.execute("SELECT COUNT(*) FROM jobs WHERE state='in_progress'").fetchone()[0],
                    "balance_irr": db.execute("SELECT COALESCE(SUM(amount_irr),0) FROM ledger").fetchone()[0],
                    "recent_jobs": reports.report(db, "jobs")[-8:],
                })
            elif path == "/api/units":
                if user.get("role") == "operator":
                    profile = user.get("profile_unit_id")
                    self.json_response(200, reports.report(db, "units", [f"id={profile}"]) if profile else [])
                    return
                self.require_role(user, "admin", "job_manager")
                self.json_response(200, reports.report(db, "units"))
            elif path == "/api/unit-drafts":
                self.require_role(user, "admin")
                self.json_response(200, drafts.list_drafts(db))
            elif path == "/api/jobs":
                if user.get("role") == "operator":
                    self.json_response(200, profiles.profile(db, user)["jobs"])
                    return
                self.require_role(user, "admin", "job_manager")
                self.json_response(200, reports.report(db, "jobs"))
            elif path == "/api/schedule":
                self.require_role(user, "admin", "job_manager")
                self.json_response(200, scheduling.queue(db))
            elif path == "/api/execution":
                if user.get("role") == "operator":
                    self.json_response(200, reports.report(db, "execution", [f"unit_id={user.get('profile_unit_id')}"]))
                    return
                self.require_role(user, "admin", "job_manager")
                self.json_response(200, reports.report(db, "execution"))
            elif path == "/api/finance":
                self.require_role(user, "admin")
                unit_id = query.get("unit_id", [None])[0]
                if unit_id is not None:
                    self.json_response(200, finance.statement(db, int(unit_id)))
                else:
                    self.json_response(200, reports.report(db, "finance"))
            elif path == "/api/reports":
                dataset = query.get("dataset", ["jobs"])[0]
                filters = query.get("filter", [])
                self.json_response(200, profiles.visible_report(db, user, dataset, filters))
            elif path == "/api/proposals":
                self.require_role(user, "admin", "job_manager")
                job_id = int(query.get("job_id", ["0"])[0])
                self.json_response(200, scheduling.propose(db, job_id))
            elif path == "/api/marketplace":
                self.require_role(user, "operator")
                unit_id = user.get("profile_unit_id")
                if not unit_id:
                    self.json_response(200, [])
                    return
                offers = []
                for item in scheduling.queue(db):
                    candidates = scheduling.propose(db, item["id"])
                    match = next((candidate for candidate in candidates if candidate["unit_id"] == unit_id), None)
                    if match:
                        offers.append({**item, "unit": match})
                self.json_response(200, offers)
            elif path == "/api/profile":
                self.require_role(user, "operator")
                self.json_response(200, profiles.profile(db, user))
            elif path == "/api/safety":
                self.require_role(user, "admin", "job_manager")
                self.json_response(200, safety.checklist(db))
            else:
                self.json_response(404, {"error": "مسیر API پیدا نشد."})

        def do_POST_api(self, path, data, db):
            if path == "/api/unit-drafts":
                self.require_role(auth.session_user(db, self.cookies().get(COOKIE_SESSION)), "admin")
                if data.get("action") != "complete":
                    raise DomainError("Draft operation is invalid.")
                result = drafts.complete(
                    db, int(data["draft_id"]), data.get("manager", ""),
                    data.get("mobile", ""), data.get("plate", ""),
                    data.get("kind", ""), data.get("tons"), data.get("color", ""),
                    data.get("notes", ""),
                )
            elif path == "/api/units":
                self.require_role(auth.session_user(db, self.cookies().get(COOKIE_SESSION)), "admin")
                action = data.pop("action", "add")
                if action == "add":
                    result = units.add(db, **data)
                elif action == "edit":
                    result = units.edit(db, **data)
                elif action == "activate":
                    result = units.activate(db, int(data["unit_id"]))
                elif action == "deactivate":
                    result = units.deactivate(db, int(data["unit_id"]), data["reason"])
                else:
                    raise DomainError("عملیات واحد نامعتبر است.")
            elif path == "/api/jobs":
                self.require_role(auth.session_user(db, self.cookies().get(COOKIE_SESSION)), "admin", "job_manager")
                action = data.pop("action", "add")
                if action == "add":
                    result = job.add(db, **data)
                elif action == "issue":
                    result = job.issue(db, int(data["job_id"]))
                elif action == "edit":
                    result = job.edit(db, **data)
                else:
                    raise DomainError("عملیات مأموریت نامعتبر است.")
            elif path == "/api/schedule":
                current_user = auth.session_user(db, self.cookies().get(COOKIE_SESSION))
                self.require_role(current_user, "admin", "job_manager")
                action = data.get("action")
                if action == "assign":
                    result = scheduling.assign(db, int(data["job_id"]), int(data["unit_id"]))
                else:
                    raise DomainError("عملیات نوبت‌دهی نامعتبر است.")
            elif path == "/api/execution":
                action = data.get("action")
                job_id = int(data["job_id"])
                current_user = auth.session_user(db, self.cookies().get(COOKIE_SESSION))
                if current_user.get("role") == "operator":
                    assignment = db.execute("SELECT unit_id FROM assignments WHERE job_id=?", (job_id,)).fetchone()
                    if not assignment or assignment["unit_id"] != current_user.get("profile_unit_id"):
                        raise DomainError("این مأموریت به پروفایل شما تخصیص داده نشده است.")
                else:
                    self.require_role(current_user, "admin", "job_manager")
                if action == "start":
                    result = execution.start(db, job_id, data.get("note", "شروع مأموریت"))
                elif action == "update":
                    result = execution.update(db, job_id, data["note"])
                elif action == "finish":
                    result = execution.finish(db, job_id, int(data["minutes"]),
                                              int(data["amount_irr"]), data["note"])
                    finance.post(db, job_id)
                else:
                    raise DomainError("عملیات اجرا نامعتبر است.")
            elif path == "/api/claim":
                current_user = auth.session_user(db, self.cookies().get(COOKIE_SESSION))
                self.require_role(current_user, "operator")
                result = scheduling.claim(db, int(data["job_id"]), current_user)
            elif path == "/api/demo/seed":
                current_user = auth.session_user(db, self.cookies().get(COOKIE_SESSION))
                self.require_role(current_user, "admin")
                result = demo.seed(db)
            elif path == "/api/safety":
                current_user = auth.session_user(db, self.cookies().get(COOKIE_SESSION))
                self.require_role(current_user, "admin", "job_manager")
                result = safety.update(db, int(data["job_id"]), data.get("status", "pending"), data.get("note", ""))
            else:
                self.json_response(404, {"error": "مسیر API پیدا نشد."})
                return
            self.json_response(200, result)

        def do_POST(self):
            request_path = urlsplit(self.path).path
            path = request_path.removeprefix(base_path) if base_path and request_path.startswith(base_path) else request_path
            if path not in {"/auth", "/logout"} and not path.startswith("/api/"):
                self.send(404, b"Not found", "text/plain; charset=utf-8")
                return
            length = int(self.headers.get("Content-Length", "0"))
            if length > 16_384:
                self.send(413, b"Request too large", "text/plain; charset=utf-8")
                return
            cookie = self.cookies()
            csrf = cookie.get(COOKIE_CSRF, "")
            if path.startswith("/api/"):
                token = self.headers.get("X-CSRF-Token", "")
                if not csrf or not secrets.compare_digest(csrf, token):
                    self.json_response(403, {"error": "نشست امنیتی منقضی شده است. صفحه را تازه کنید."})
                    return
                if self.headers.get("Content-Type", "").split(";")[0] != "application/json":
                    self.json_response(415, {"error": "درخواست باید JSON باشد."})
                    return
                try:
                    data = json.loads(self.rfile.read(length) or b"{}")
                    with database(db_path) as db:
                        user = auth.session_user(db, cookie.get(COOKIE_SESSION))
                        if not user:
                            self.json_response(401, {"error": "برای ادامه وارد شوید."})
                            return
                        self.do_POST_api(path, data, db)
                except (DomainError, ValueError, TypeError, KeyError, sqlite3.Error) as error:
                    self.json_response(400, {"error": str(error)})
                return

            fields = parse_qs(self.rfile.read(length).decode("utf-8"), keep_blank_values=True)
            form = {key: value[-1] for key, value in fields.items()}
            if not csrf or not secrets.compare_digest(csrf, form.get("csrf", "")):
                self.page(message="نشست فرم منقضی شده است. صفحه را تازه کنید.", register_mode=form.get("mode") == "register")
                return

            try:
                with database(db_path) as db:
                    if path == "/logout":
                        auth.revoke_session(db, cookie.get(COOKIE_SESSION))
                        headers = [
                            ("Set-Cookie", self.cookie_header(COOKIE_SESSION, "", max_age=0)),
                            ("Set-Cookie", self.cookie_header(COOKIE_CSRF, "", http_only=False, max_age=0)),
                        ]
                        self.page(extra=headers)
                        return
                    if form.get("mode") == "register":
                        user = auth.register(
                            db, form.get("name", ""), "",
                            form.get("mobile", ""), form.get("password", "1234"),
                            form.get("role", "operator"),
                        )
                    else:
                        user = auth.authenticate(db, form.get("login", ""), form.get("password", ""))
                    session = auth.create_session(db, user["id"])
                self.send_response(303)
                self.send_header("Location", (base_path or "") + "/")
                self.send_header("Set-Cookie", self.cookie_header(COOKIE_SESSION, session, max_age=auth.SESSION_SECONDS))
                self.send_header("Set-Cookie", self.cookie_header(COOKIE_CSRF, csrf, http_only=False, max_age=3600))
                self.end_headers()
            except (DomainError, ValueError) as error:
                self.page(message=str(error), register_mode=form.get("mode") == "register")

    try:
        server = ThreadingHTTPServer((host, port), Handler)
    except OSError as error:
        raise SystemExit(f"Cannot listen on {host}:{port}: {error}") from error
    print(f"Mansur dashboard listening on http://{host}:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


def main():
    parser = argparse.ArgumentParser(prog="mansur-web", description="Mansur web dashboard")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=45678)
    parser.add_argument("--db", default=None)
    parser.add_argument("--base-path", default="", help="URL prefix, for example /mansur")
    parser.add_argument("--insecure-http", action="store_true", help="Allow non-secure cookies for local testing only")
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("--port must be between 1 and 65535")
    serve(args.host, args.port, args.db, not args.insecure_http, args.base_path)


if __name__ == "__main__":
    main()
