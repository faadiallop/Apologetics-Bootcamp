"""Issue #362: while Spanish training is set aside, the script checks leave the Spanish verses
alone unless asked (--scripture), so a run that cannot reach the Spanish text still passes."""
import json
import os
import subprocess
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import checks  # noqa: E402


class SpanishOff(unittest.TestCase):
    def test_off_by_default_and_on_when_asked(self):
        self.assertFalse(checks.SPANISH_ON)
        self.assertFalse(checks.spanish_wanted(False))
        self.assertTrue(checks.spanish_wanted(True))

    def test_a_plain_run_skips_the_spanish_verses(self):
        out = subprocess.run([sys.executable, os.path.join(checks.HERE, "checks.py"), "--json"],
                             capture_output=True, encoding="utf-8").stdout
        rows = [r for r in json.loads(out) if "spanish" in json.dumps(r)]
        self.assertEqual(len(rows), 1, rows)
        self.assertIn("SKIP", json.dumps(rows[0]))


if __name__ == "__main__":
    unittest.main()
