import argparse
import html
import http.cookies
import json
import secrets
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs

from . import auth
from .storage import DomainError, database


COOKIE_SESSION = "mansur_session"
COOKIE_CSRF = "mansur_csrf"
PAGE = Path(__file__).resolve().parent.parent / "web" / "index.html"
STYLE = Path(__file__).resolve().parent.parent / "web" / "style.css"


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
            path = self.path.removeprefix(base_path) if base_path and self.path.startswith(base_path) else self.path
            if path == "/style.css":
                try:
                    content = STYLE.read_bytes()
                except OSError:
                    self.send(404, b"Not found", "text/plain; charset=utf-8")
                    return
                self.send(200, content, "text/css; charset=utf-8")
                return
            if path != "/":
                self.send(404, b"Not found", "text/plain; charset=utf-8")
                return
            cookie = self.cookies()
            with database(db_path) as db:
                user = auth.session_user(db, cookie.get(COOKIE_SESSION))
            self.page(user=user, csrf=cookie.get(COOKIE_CSRF))

        def do_POST(self):
            path = self.path.removeprefix(base_path) if base_path and self.path.startswith(base_path) else self.path
            if path not in {"/auth", "/logout"}:
                self.send(404, b"Not found", "text/plain; charset=utf-8")
                return
            length = int(self.headers.get("Content-Length", "0"))
            if length > 16_384:
                self.send(413, b"Request too large", "text/plain; charset=utf-8")
                return
            fields = parse_qs(self.rfile.read(length).decode("utf-8"), keep_blank_values=True)
            form = {key: value[-1] for key, value in fields.items()}
            cookie = self.cookies()
            csrf = cookie.get(COOKIE_CSRF, "")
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
                            db, form.get("name", ""), form.get("email", ""),
                            form.get("mobile", ""), form.get("password", ""),
                        )
                    else:
                        user = auth.authenticate(db, form.get("login", ""), form.get("password", ""))
                    session = auth.create_session(db, user["id"])
                self.page(
                    user=user,
                    extra=(("Set-Cookie", self.cookie_header(COOKIE_SESSION, session, max_age=auth.SESSION_SECONDS)),),
                )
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
