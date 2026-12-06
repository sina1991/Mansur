import argparse
import html
import http.cookies
import json
import secrets
import os
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

from . import access, auth, demo, drafts, execution, finance, job, profiles, reports, safety, scheduling, tracking, units
from .storage import DomainError, database, rows
import sqlite3


class AccessDenied(DomainError):
    pass


COOKIE_SESSION = "mansur_session"
COOKIE_CSRF = "mansur_csrf"
PAGE = Path(__file__).resolve().parent.parent / "web" / "index.html"
STYLE = Path(__file__).resolve().parent.parent / "web" / "style.css"
DASHBOARD = Path(__file__).resolve().parent.parent / "web" / "dashboard.html"
SCRIPT = Path(__file__).resolve().parent.parent / "web" / "dashboard.js"
ASSETS = Path(__file__).resolve().parent.parent / "web" / "assets"
TRACK_PAGE = PAGE.with_name("track.html")
EXTRA_STATIC = {
    "/dashboard.css": ("dashboard.css", "text/css; charset=utf-8"),
    **{f"/dashboard/{name}.js": (f"dashboard/{name}.js", "text/javascript; charset=utf-8")
       for name in (
           "overview", "components", "forms", "translations", "missions", "fleet", "operations", "location",
           "units-page", "jobs-page", "schedule-page", "finance-page", "reports-page", "users-page",
           "chat-page", "safety-page", "profile-page", "marketplace-page",
       )},
    "/track.js": ("track.js", "text/javascript; charset=utf-8"),
    "/mission-map.js": ("mission-map.js", "text/javascript; charset=utf-8"),
    "/execution.js": ("execution.js", "text/javascript; charset=utf-8"),
    "/vendor/leaflet.js": ("vendor/leaflet/dist/leaflet.js", "text/javascript; charset=utf-8"),
    "/vendor/leaflet.css": ("vendor/leaflet/dist/leaflet.css", "text/css; charset=utf-8"),
    "/vendor/qrcode.js": ("vendor/qr/qrcode.js", "text/javascript; charset=utf-8"),
}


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
    template = template.replace('href="/style.css"', f'href="{base_path}/style.css"')
    template = template.replace('src="/dashboard.js"', f'src="{base_path}/dashboard.js"')
    template = template.replace('"/map-assets/', f'"{base_path}/map-assets/')
    for path in EXTRA_STATIC:
        template = template.replace(f'src="{path}"', f'src="{base_path}{path}"')
        template = template.replace(f'href="{path}"', f'href="{base_path}{path}"')
    template = template.replace('action="/logout"', f'action="{base_path}/logout"')
    template = template.replace('<body class="dashboard-body lang-fa">', '<body class="dashboard-body lang-fa" data-user="' + html.escape(user["name"], quote=True) + '" data-role="' + html.escape(user.get("role", "operator"), quote=True) + '" data-access="' + html.escape(json.dumps(user["permissions"]), quote=True) + '">')
    return template.encode("utf-8")


def serve(host="127.0.0.1", port=45678, db_path=None, secure_cookies=True, base_path=""):
    if db_path is None:
        db_path = os.environ.get("MANSUR_DB", "~/.local/share/mansur/units.sqlite3")

    map_assets = Path(os.environ.get("MANSUR_MAP_DIR", PAGE.parent.parent / "data" / "map-assets")).expanduser().resolve()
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
            self.send_header("Content-Security-Policy", "default-src 'self'; img-src 'self' data: blob:; worker-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'")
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

        def map_asset(self, path):
            relative = unquote(path.removeprefix("/map-assets/"))
            try:
                candidate = (map_assets / relative).resolve()
            except (OSError, ValueError, RuntimeError):
                self.send(404, b"Map asset not found", "text/plain; charset=utf-8")
                return
            types = {".js": "text/javascript", ".css": "text/css", ".json": "application/json",
                     ".png": "image/png", ".pbf": "application/x-protobuf", ".pmtiles": "application/octet-stream"}
            if not candidate.is_relative_to(map_assets) or candidate.suffix not in types or not candidate.is_file():
                self.send(404, b"Map asset not installed", "text/plain; charset=utf-8")
                return
            with candidate.open("rb") as handle:
                stat = os.fstat(handle.fileno())
                size = stat.st_size
                start, end = 0, size - 1
                etag = f'"{stat.st_mtime_ns:x}-{size:x}"'
                request_range = self.headers.get("Range")
                if request_range:
                    match = re.fullmatch(r"bytes=(\d{1,18})-(\d{0,18})", request_range)
                    if match:
                        start = int(match[1])
                        if match[2]:
                            end = min(end, int(match[2]))
                    if not match or start > end:
                        self.send(416, b"", types[candidate.suffix], (("Content-Range", f"bytes */{size}"),))
                        return
                status = 206 if request_range else 200
                if not request_range and self.headers.get("If-None-Match") == etag:
                    self.send_response(304)
                    self.send_header("ETag", etag)
                    self.end_headers()
                    return
                self.send_response(status)
                self.send_header("Content-Type", types[candidate.suffix])
                self.send_header("X-Content-Type-Options", "nosniff")
                self.send_header("Accept-Ranges", "bytes")
                self.send_header("ETag", etag)
                self.send_header("Cache-Control", "public, max-age=3600" if candidate.suffix != ".pmtiles" else "no-cache")
                remaining = end - start + 1
                self.send_header("Content-Length", str(remaining))
                if request_range:
                    self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
                self.end_headers()
                handle.seek(start)
                try:
                    while remaining and (chunk := handle.read(min(65536, remaining))):
                        self.wfile.write(chunk)
                        remaining -= len(chunk)
                except (BrokenPipeError, ConnectionResetError):
                    pass

        def do_GET(self):
            request_path = urlsplit(self.path).path
            path = request_path.removeprefix(base_path) if base_path and request_path.startswith(base_path) else request_path
            if path.startswith("/map-assets/"):
                self.map_asset(path)
                return
            if path == "/track":
                template = TRACK_PAGE.read_text(encoding="utf-8")
                template = template.replace('href="/style.css"', f'href="{base_path}/style.css"')
                template = template.replace('src="/track.js"', f'src="{base_path}/track.js"')
                self.send(200, template.encode("utf-8"), "text/html; charset=utf-8",
                          (("Permissions-Policy", "geolocation=(self)"),))
                return
            if path in EXTRA_STATIC:
                filename, content_type = EXTRA_STATIC[path]
                self.send(200, (PAGE.parent / filename).read_bytes(), content_type)
                return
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
                if user:
                    user["permissions"] = access.permissions(db, user)
                if path.startswith("/api/"):
                    if not user:
                        self.json_response(401, {"error": "برای ادامه وارد شوید."})
                    else:
                        try:
                            self.do_GET_api(path, parse_qs(urlsplit(self.path).query), db, user)
                        except AccessDenied as error:
                            self.json_response(403, {"error": str(error)})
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
            if user["role"] not in roles:
                raise AccessDenied("این بخش برای نقش کاربری شما فعال نیست.")

        def require_permissions(self, user, *permissions):
            if not all(permission in user["permissions"] for permission in permissions):
                raise AccessDenied("مدیر سیستم هنوز دسترسی این بخش را فعال نکرده است.")

        def execution_scope(self, user):
            if user["role"] == "operator":
                return profiles.own_job_ids(user)
            self.require_permissions(user, "execution")
            return None

        def require_execution_job(self, db, user, job_id):
            scope = self.execution_scope(user)
            query, args = scope or ("SELECT job_id FROM assignments", ())
            if not db.execute(f"SELECT 1 FROM ({query}) WHERE job_id=?", (*args, job_id)).fetchone():
                raise AccessDenied("این مأموریت در محدودهٔ دسترسی شما نیست.")

        def do_GET_api(self, path, query, db, user):
            if path == "/api/overview":
                self.json_response(200, profiles.overview(db, user))
            elif path == "/api/users":
                self.require_role(user, "admin")
                self.json_response(200, access.list_users(db))
            elif path == "/api/units":
                self.require_permissions(user, "units")
                self.json_response(200, reports.report(db, "units"))
            elif path == "/api/unit-drafts":
                self.require_permissions(user, "units")
                self.json_response(200, drafts.list_drafts(db))
            elif path == "/api/jobs":
                self.require_permissions(user, "jobs")
                self.json_response(200, reports.report(db, "jobs"))
            elif path == "/api/schedule":
                self.require_permissions(user, "schedule")
                self.json_response(200, scheduling.queue(db))
            elif path == "/api/execution-jobs":
                missions = execution.mission_list(db, self.execution_scope(user))
                self.json_response(200, {"missions": missions, "stages": execution.STAGES,
                                         "stale_after": tracking.STALE_SECONDS})
            elif path == "/api/execution-route":
                job_id = int(query.get("job_id", ["0"])[0])
                self.require_execution_job(db, user, job_id)
                self.json_response(200, tracking.route(db, job_id, int(query.get("after", ["0"])[0])))
            elif path == "/api/execution" and "job_id" in query:
                job_id = int(query["job_id"][0])
                self.require_execution_job(db, user, job_id)
                detail = execution.status(db, job_id)
                if user["role"] != "admin":
                    detail["job"].pop("gps_source_url", None)
                detail["tracking"] = tracking.status(db, job_id, include_invite=user["role"] in {"operator", "admin"})
                self.json_response(200, detail)
            elif path == "/api/execution":
                if self.execution_scope(user) is None:
                    result = reports.report(db, "execution")
                else:
                    result = profiles.visible_report(db, user, "execution", scope="own")
                self.json_response(200, result)
            elif path == "/api/finance-units":
                self.require_permissions(user, "finance")
                self.json_response(200, rows(db, "SELECT id, manager, plate FROM units ORDER BY id"))
            elif path == "/api/finance":
                if "finance" not in user["permissions"]:
                    if not user.get("profile_unit_id") or "unit_id" in query:
                        raise AccessDenied("دسترسی به دفتر مالی سراسری فعال نیست.")
                    self.json_response(200, profiles.visible_report(db, user, "finance", scope="own"))
                    return
                unit_id = query.get("unit_id", [None])[0]
                if unit_id is not None:
                    self.json_response(200, finance.statement(db, int(unit_id)))
                else:
                    self.json_response(200, reports.report(db, "finance"))
            elif path == "/api/report-options":
                self.json_response(200, profiles.report_options(user))
            elif path == "/api/reports":
                dataset = query.get("dataset", ["jobs"])[0]
                filters = query.get("filter", [])
                scope = query.get("scope", ["own" if user.get("profile_unit_id") else "global"])[0]
                if dataset not in profiles.report_options(user).get(scope, []):
                    raise AccessDenied("این گزارش در محدودهٔ دسترسی شما نیست.")
                self.json_response(200, profiles.visible_report(db, user, dataset, filters, scope))
            elif path == "/api/proposals":
                self.require_permissions(user, "schedule")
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
                self.require_permissions(user, "safety")
                self.json_response(200, safety.checklist(db))
            else:
                self.json_response(404, {"error": "مسیر API پیدا نشد."})

        def do_POST_api(self, path, data, db, user):
            if path == "/api/users":
                self.require_role(user, "admin")
                result = access.set_permission(db, int(data["user_id"]), data["permission"], data["enabled"])
            elif path == "/api/profile":
                self.require_role(user, "operator")
                result = profiles.update_unit(db, user, **data)
            elif path == "/api/unit-drafts":
                self.require_permissions(user, "units")
                if data.get("action") != "complete":
                    raise DomainError("Draft operation is invalid.")
                result = drafts.complete(
                    db, int(data["draft_id"]), data.get("manager", ""),
                    data.get("mobile", ""), data.get("plate", ""),
                    data.get("kind", ""), data.get("tons"), data.get("color", ""),
                    data.get("notes", ""),
                )
            elif path == "/api/units":
                self.require_permissions(user, "units")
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
                self.require_permissions(user, "jobs")
                action = data.pop("action", "add")
                if action == "add":
                    result = job.add(db, **data)
                elif action == "issue":
                    self.require_permissions(user, "issue")
                    result = job.issue(db, int(data["job_id"]))
                elif action == "edit":
                    result = job.edit(db, **data)
                else:
                    raise DomainError("عملیات مأموریت نامعتبر است.")
            elif path == "/api/schedule":
                self.require_permissions(user, "schedule")
                action = data.get("action")
                if action == "assign":
                    result = scheduling.assign(db, int(data["job_id"]), int(data["unit_id"]))
                else:
                    raise DomainError("عملیات نوبت‌دهی نامعتبر است.")
            elif path == "/api/execution":
                self.require_role(user, "operator")
                job_id = int(data["job_id"])
                self.require_execution_job(db, user, job_id)
                action = data["action"]
                result = execution.transition(db, job_id, "progress" if action == "update" else action,
                                              data.get("note", ""), data.get("amount_irr"))
            elif path == "/api/execution-tracking":
                job_id = int(data["job_id"])
                self.require_execution_job(db, user, job_id)
                if data["action"] == "invite":
                    self.require_role(user, "operator", "admin")
                    result = tracking.issue_invite(db, job_id)
                elif data["action"] == "source":
                    self.require_role(user, "admin")
                    result = tracking.set_source(db, job_id, data["url"])
                else:
                    raise DomainError("عملیات ردیابی معتبر نیست.")
            elif path == "/api/claim":
                self.require_role(user, "operator")
                result = scheduling.claim(db, int(data["job_id"]), user)
            elif path == "/api/demo/seed":
                self.require_role(user, "admin")
                result = demo.seed(db)
            elif path == "/api/safety":
                self.require_permissions(user, "safety")
                result = safety.update(db, int(data["job_id"]), data.get("status", "pending"), data.get("note", ""))
            else:
                return 404, {"error": "مسیر API پیدا نشد."}
            return 200, result

        def do_POST(self):
            request_path = urlsplit(self.path).path
            path = request_path.removeprefix(base_path) if base_path and request_path.startswith(base_path) else request_path
            if path not in {"/auth", "/logout", "/track-api"} and not path.startswith("/api/"):
                self.send(404, b"Not found", "text/plain; charset=utf-8")
                return
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 <= length <= 16_384:
                self.send(413, b"Request too large", "text/plain; charset=utf-8")
                return
            if path == "/track-api":
                if self.headers.get("Content-Type", "").split(";")[0] != "application/json":
                    self.json_response(415, {"error": "درخواست باید JSON باشد."})
                    return
                try:
                    data = json.loads(self.rfile.read(length))
                    if not isinstance(data, dict):
                        raise DomainError("درخواست موقعیت معتبر نیست.")
                    auth_header = self.headers.get("Authorization", "")
                    token = auth_header.removeprefix("Bearer ") if auth_header.startswith("Bearer ") else ""
                    with database(db_path) as db:
                        result = tracking.phone_request(db, int(data["job_id"]), data["action"], token, data)
                    self.json_response(200, result)
                except tracking.TrackingDenied as error:
                    self.json_response(403, {"error": str(error)})
                except (DomainError, TypeError, ValueError, KeyError, OverflowError, sqlite3.Error) as error:
                    self.json_response(400, {"error": str(error)})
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
                    if not isinstance(data, dict):
                        raise DomainError("درخواست باید یک شیء JSON باشد.")
                    with database(db_path) as db:
                        user = auth.session_user(db, cookie.get(COOKIE_SESSION))
                        if not user:
                            self.json_response(401, {"error": "برای ادامه وارد شوید."})
                            return
                        user["permissions"] = access.permissions(db, user)
                        status, result = self.do_POST_api(path, data, db, user)
                    self.json_response(status, result)
                except AccessDenied as error:
                    self.json_response(403, {"error": str(error)})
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
                            auth.normalize_signup_mobile(form.get("mobile", "")), form.get("password", "1234"),
                            link_existing=False,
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
