"""Blueprint #391, C24: the script checks fail for a conversation test that doesn't say how it is asked of the site's
coach (measure/site-tests.json)."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import coverage  # noqa: E402


class SiteTests(unittest.TestCase):
    def checked(self, add=None, table=None):
        """The site-tests rows of checks.py's report, run on a copy of the repo: given one more test, or a changed table."""
        with tempfile.TemporaryDirectory() as tmp:
            root = os.path.join(tmp, "repo")
            shutil.copytree(coverage.ROOT, root,
                            ignore=shutil.ignore_patterns(".git", "node_modules", "mason-foundations", ".wrangler"))
            if add:
                shutil.copytree(os.path.join(root, coverage.EVALS, "pauses-on-a-drilled-miss"),
                                os.path.join(root, coverage.EVALS, add))
            if table:
                path = os.path.join(root, "measure", "site-tests.json")
                with open(path, encoding="utf-8") as f:
                    rows = json.load(f)
                table(rows)
                with open(path, "w", encoding="utf-8") as f:
                    json.dump(rows, f)
            done = subprocess.run([sys.executable, os.path.join(root, "measure", "checks.py"), "--json"],
                                  capture_output=True, encoding="utf-8", check=False)
            rows = [r for r in json.loads(done.stdout) if r["check"] == "site-tests"]
            return done.returncode, rows

    def failed(self, name, **given):
        code, rows = self.checked(**given)
        self.assertNotEqual(code, 0)
        self.assertEqual([r["status"] for r in rows], ["FAIL"], rows)
        self.assertIn(name, rows[0]["detail"])

    def test_c24_every_test_has_its_line(self):
        _, rows = self.checked()
        self.assertEqual([r["status"] for r in rows], ["PASS"], rows)

    def test_c24_a_new_test_with_no_line_fails(self):
        self.failed("a-new-test", add="a-new-test")

    def test_c24_a_line_that_does_not_say_how_fails(self):
        self.failed("pauses-on-a-drilled-miss", table=lambda rows: rows["pauses-on-a-drilled-miss"].pop("how"))


if __name__ == "__main__":
    unittest.main()
