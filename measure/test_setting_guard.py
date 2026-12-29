"""Blueprint #391, C32: the script checks fail for any setting but the one that ships while main can't judge it.
checks.py is run in a clone of a repo of the test's own, whose main has the release's rules, or lacks them, or is not
there at all.
Run: python3 -m unittest discover -s measure -p 'test_*.py'"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import coverage  # noqa: E402
from test_site_release import HAIKU, SONNET, setting  # noqa: E402

COMMAND = 'run: |\n  coach="$(python3 measure/release.py name origin/next)"\n'


class TheGuard(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.dir = d.name
        self.origin = os.path.join(d.name, "origin")
        shutil.copytree(coverage.ROOT, self.origin, ignore=shutil.ignore_patterns(
            ".git", "node_modules", "mason-foundations", ".wrangler"))
        self.git(self.origin, "init", "-q", "-b", "main")

    def git(self, at, *args):
        return subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@example.com", *args], cwd=at,
                              capture_output=True, encoding="utf-8", check=True).stdout.strip()

    def write(self, at, path, text):
        os.makedirs(os.path.dirname(os.path.join(at, path)), exist_ok=True)
        with open(os.path.join(at, path), "w", encoding="utf-8") as f:
            f.write(text)

    def commit(self, at):
        self.git(at, "add", "-A")
        self.git(at, "commit", "-q", "--allow-empty", "-m", "x")

    def checked(self, coaches, main="rules", shallow=False):
        """(the guard's row, the clone), with this setting on next and this main."""
        script, workflow = os.path.join("measure", "release.py"), ".github/workflows/release.yml"
        with open(os.path.join(HERE, "release.py"), encoding="utf-8") as f:
            rules = f.read()
        self.write(self.origin, script, "import sys\nsys.exit(2)\n" if main == "old script" else rules)
        self.write(self.origin, workflow, "# measure/release.py name\n" if main == "old workflow" else COMMAND)
        self.commit(self.origin)
        self.commit(self.origin)
        self.git(self.origin, "checkout", "-q", "-b", "next")
        self.write(self.origin, "site/coach.json", json.dumps(coaches))
        self.write(self.origin, script, rules)
        self.commit(self.origin)
        if main == "none":
            self.git(self.origin, "branch", "-q", "-D", "main")
        clone = os.path.join(self.dir, "clone")
        self.git(self.dir, "clone", "-q", "--branch", "next", "--single-branch",
                 *(["--depth", "1"] if shallow else []), "file://" + self.origin, clone)
        cache = os.path.join(HERE, ".cache")
        if os.path.isdir(cache):
            shutil.copytree(cache, os.path.join(clone, "measure", ".cache"), dirs_exist_ok=True)
        done = subprocess.run([sys.executable, os.path.join(clone, "measure", "checks.py"), "--json"],
                              capture_output=True, encoding="utf-8", check=False)
        rows = [r for r in json.loads(done.stdout) if r["check"] == "coach-setting"]
        self.assertEqual(len(rows), 1, done.stdout + done.stderr)
        if rows[0]["status"] == "FAIL":
            self.assertNotEqual(done.returncode, 0)
        return rows[0], clone

    def test_c32_with_the_setting_that_ships_it_fetches_nothing_and_passes(self):
        row, clone = self.checked(setting(), main="none")
        self.assertEqual(row["status"], "PASS", row)
        self.assertFalse(os.path.exists(os.path.join(clone, ".git", "FETCH_HEAD")))

    def test_c32_another_setting_passes_when_main_has_the_rules(self):
        for coaches in (setting(HAIKU), setting(SONNET, HAIKU)):
            row, clone = self.checked(coaches, shallow=True)
            self.assertEqual(row["status"], "PASS", row)
            shutil.rmtree(clone)
            shutil.rmtree(os.path.join(self.origin, ".git"))
            self.git(self.origin, "init", "-q", "-b", "main")

    def test_c32_it_fails_when_main_lacks_the_script_the_workflow_or_itself(self):
        for main in ("old script", "old workflow", "none"):
            row, clone = self.checked(setting(HAIKU), main=main)
            self.assertEqual(row["status"], "FAIL", (main, row))
            shutil.rmtree(clone)
            shutil.rmtree(os.path.join(self.origin, ".git"))
            self.git(self.origin, "init", "-q", "-b", "main")

    def test_c32_a_full_clone_keeps_its_history(self):
        _, clone = self.checked(setting(HAIKU))
        self.assertEqual(self.git(clone, "rev-parse", "--is-shallow-repository"), "false")


if __name__ == "__main__":
    unittest.main()
