import json
import os
import subprocess
import sys
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path


class MansurCLI(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.env = dict(os.environ, MANSUR_DB=str(Path(directory.name) / "test.sqlite3"))
        self.launcher = Path(__file__).resolve().parents[1] / "mansur"

    def invoke(self, *args):
        return subprocess.run(
            [sys.executable, str(self.launcher), *args], env=self.env, text=True, capture_output=True,
        )

    def cli(self, *args, error=None):
        result = self.invoke(*args)
        if error:
            self.assertNotEqual(result.returncode, 0)
            self.assertIn(error, result.stderr)
            return
        self.assertEqual(result.returncode, 0, result.stderr)
        return json.loads(result.stdout)

    def add_unit(self, name, plate, error=None):
        return self.cli(
            "-unit", "-add", "--manager", name, "--mobile", "09120000001",
            "--plate", plate, "--kind", "telescopic", "--tons", "50", "--color", "زرد",
            "--notes", "فقط صبح", error=error,
        )

    def issue_job(self, priority):
        job = self.cli(
            "-job", "-add", "--customer", "مشتری", "--site", "محل", "--kind", "telescopic",
            "--tons", "40", "--scope", "کار", "--priority", str(priority),
        )
        self.cli("-job", "-issue", "--job-id", str(job["id"]))
        return str(job["id"])

    def test_plate_history_and_completion_across_profiles(self):
        plate = "۱۲ الف ۳۴۵ ایران ۶۷"
        self.add_unit("رضا", plate)
        self.add_unit("علی", "12 الف 345 ایران 67", error="active unit 1")
        first = self.issue_job(1)
        second = self.issue_job(5)
        self.assertEqual([str(row["id"]) for row in self.cli("-schedule", "-queue")], [second, first])
        self.assertEqual(self.cli("-schedule", "-propose", "--job-id", first)[0]["notes"], "فقط صبح")
        self.cli("-schedule", "-assign", "--job-id", first, "--unit-id", "1")
        self.cli("-execution", "-accept", "--job-id", first)
        self.cli("-execution", "-start", "--job-id", first)
        self.cli("-unit", "-deactivate", "--id", "1", "--reason", "پایان همکاری")
        self.add_unit("علی", "12 الف 345 ایران 67")
        self.assertEqual([u["id"] for u in self.cli("-unit", "-show")], [2])
        self.cli("-unit", "-activate", "--id", "1", error="active unit 2")
        self.assertEqual(self.cli("-schedule", "-propose", "--job-id", second), [])
        self.cli("-schedule", "-assign", "--job-id", second, "--unit-id", "2", error="unavailable")
        self.cli("-execution", "-arrive", "--job-id", first)
        self.cli("-execution", "-end-work", "--job-id", first)
        self.cli("-execution", "-return", "--job-id", first)
        self.cli("-execution", "-finish", "--job-id", first,
                 "--amount-irr", "500", "--note", "پایان")
        self.cli("-finance", "-post", "--job-id", first)
        self.assertEqual(self.cli("-finance", "-statement", "--id", "1")["balance_irr"], 500)
        self.assertEqual(self.cli("-finance", "-statement", "--id", "2")["balance_irr"], 0)
        self.cli("-unit", "-edit", "--id", "1", "--plate", "CR-OLD")
        history = self.cli("-unit", "-history", "--plate", plate)
        self.assertEqual([entry["unit"]["id"] for entry in history], [1, 2])
        self.assertEqual(history[0]["assignments"][0]["manager"], "رضا")
        self.assertEqual(len(history[0]["finance"]), 1)
        self.assertEqual(self.cli("-schedule", "-propose", "--job-id", second)[0]["unit_id"], 2)

    def test_filters_and_query_validation(self):
        self.add_unit("رضا", "CR-1")
        self.add_unit("علی", "CR-2")
        self.cli("-unit", "-edit", "--id", "1", "--plate", "CR-2", error="active unit 2")
        matches = self.cli("-report", "-show", "--dataset", "unit-changes",
                           "--filter", "snapshot.tons>=50", "--filter", "snapshot.manager~رض")
        self.assertEqual(len(matches), 1)
        self.cli("-report", "-show", "--dataset", "units", "--filter", "invalid=1", error="Unknown filter")
        self.cli("-unit", "-edit", "--id", "1", "--notes", "")
        self.assertEqual(self.cli("-unit", "-search", "--filter", "notes~صبح")[0]["id"], 2)

    def test_concurrent_add_enforces_unique_active_plate(self):
        args = ("-unit", "-add", "--manager", "رضا", "--mobile", "09120000001",
                "--plate", "CR-1", "--kind", "telescopic", "--tons", "50", "--color", "زرد")
        with ThreadPoolExecutor(max_workers=2) as pool:
            outcomes = list(pool.map(lambda _: self.invoke(*args), range(2)))
        self.assertEqual(sorted(result.returncode for result in outcomes), [0, 1])
        self.assertIn("Deactivate it first", next(result.stderr for result in outcomes if result.returncode))

    def test_help_and_spaced_single_dash_syntax(self):
        empty = subprocess.run(
            [sys.executable, str(self.launcher)], env=self.env, text=True, capture_output=True,
        )
        self.assertEqual(empty.returncode, 0)
        self.assertIn("positional arguments", empty.stdout)
        self.assertEqual(self.cli("-", "unit", "-", "show"), [])
        self.add_unit("رضا", "CR-1")
        self.assertEqual(self.cli("-", "unit", "-", "show")[0]["manager"], "رضا")
        self.assertEqual(self.cli("-unit", "-show")[0]["manager"], "رضا")

    def test_first_registered_user_becomes_admin_and_accepts_national_mobile(self):
        first = self.cli(
            "-user", "-add", "--name", "مدیر نخست", "--mobile", "9151504623",
            "--password", "1234", "--role", "operator",
        )
        self.assertEqual(first["role"], "admin")
        self.assertEqual(first["mobile"], "+989151504623")
        second = self.cli(
            "-user", "-add", "--name", "اپراتور", "--mobile", "9151504624",
            "--password", "1234", "--role", "operator",
        )
        self.assertEqual(second["role"], "operator")
