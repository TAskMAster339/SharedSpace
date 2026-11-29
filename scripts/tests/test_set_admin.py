import os
from pathlib import Path
import subprocess
import tempfile
import unittest


SCRIPT = Path(__file__).resolve().parents[1] / "set-admin.sh"


class SetAdminTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.directory = Path(temporary.name)
        self.env_file = self.directory / "test.env"
        self.env_file.touch()
        self.calls = self.directory / "calls"
        docker = self.directory / "docker"
        docker.write_text(
            """#!/bin/sh
test -z "${DATABASE_URL:-}" || exit 99
printf '%s\n' "$@" >> "$TEST_CALLS"
case "${6:-}" in
  config) printf 'DATABASE_URL=%s\n' "$TEST_DSN" ;;
  exec) cat > "$TEST_SQL"; printf '%s\n' "$TEST_STATUS" ;;
  *) exit 98 ;;
esac
"""
        )
        docker.chmod(0o755)
        self.env = {
            **os.environ,
            "PATH": f"{self.directory}:{os.environ['PATH']}",
            "ENV_FILE": str(self.env_file),
            "DATABASE_URL": "postgres://must-not-be-used",
            "TEST_DSN": "postgres://test-user:test-secret@postgres/test-db",
            "TEST_CALLS": str(self.calls),
            "TEST_SQL": str(self.directory / "input"),
        }

    def run_script(self, status, email="test@example.net"):
        return subprocess.run(
            [str(SCRIPT), email],
            env={**self.env, "TEST_STATUS": status},
            capture_output=True,
            text=True,
        )

    def test_uses_compose_env_and_passes_email_to_psql_separately(self):
        email = "test@example.net' OR true --"
        result = self.run_script("promoted", email)
        self.assertEqual(result.returncode, 0, result.stderr)
        argv = self.calls.read_text().splitlines()
        self.assertIn(str(self.env_file), argv)
        self.assertEqual(argv[-1], email)
        connection, sql = (self.directory / "input").read_text().split("\n", 1)
        self.assertEqual(connection, self.env["TEST_DSN"])
        self.assertIn("lower(btrim(:'email'))", sql)
        self.assertNotIn(email, sql)
        self.assertNotIn("test-secret", result.stdout + result.stderr)

    def test_handles_existing_admin_and_reports_missing_or_inactive_accounts(self):
        self.assertEqual(self.run_script("already_admin").returncode, 0)
        for status, message in (("missing", "не найден"), ("inactive", "подтвердите email")):
            with self.subTest(status=status):
                result = self.run_script(status)
                self.assertEqual(result.returncode, 1)
                self.assertIn(message, result.stderr)


if __name__ == "__main__":
    unittest.main()
