import re
import unittest
from pathlib import PurePosixPath

from mansur_core.web import DASHBOARD, EXTRA_STATIC, SCRIPT, render_dashboard


class DashboardAssets(unittest.TestCase):
    def test_stylesheet_and_entrypoint_respect_base_path(self):
        dashboard = render_dashboard(
            {"name": "Sample operator", "role": "operator", "permissions": []},
            "sample-csrf",
            "/mansur",
        ).decode("utf-8")
        self.assertIn('href="/mansur/dashboard.css"', dashboard)
        self.assertIn('type="module" src="/mansur/dashboard.js"', dashboard)

    def test_dependencies_are_registered_as_javascript(self):
        pending = [("/dashboard.js", SCRIPT)]
        seen = set()
        while pending:
            url, file = pending.pop()
            if url in seen:
                continue
            seen.add(url)
            for specifier in re.findall(r'\bfrom\s+"(\./[^"]+\.js)"', file.read_text(encoding="utf-8")):
                dependency = str(PurePosixPath(url).parent / specifier)
                self.assertIn(dependency, EXTRA_STATIC)
                filename, content_type = EXTRA_STATIC[dependency]
                self.assertEqual(content_type, "text/javascript; charset=utf-8")
                pending.append((dependency, DASHBOARD.parent / filename))
