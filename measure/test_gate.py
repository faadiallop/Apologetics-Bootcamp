"""Tests of the report that runs on each pull request (measure/gate.py).
Run: python3 -m unittest discover -s measure -p 'test_*.py'"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SKILL = "skills/apologetics-boot-camp/SKILL.md"


def git(repo, *args):
    return subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@example.com", *args], cwd=repo,
                          capture_output=True, encoding="utf-8", check=True).stdout.strip()


def put(repo, path, text):
    full = os.path.join(repo, path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "w", encoding="utf-8") as f:
        f.write(text)


class Report(unittest.TestCase):
    """A made-up change, run through the report command."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.repo = tmp.name
        git(self.repo, "init", "-q")
        put(self.repo, SKILL, "# Skill\n\n## A. Hints in the middle of a conversation\n\nGive one hint.\n")
        put(self.repo, "measure/evals/hint-test/case.yaml",
            'name: hint-test\nexpected_outcome: |\n  Guards "Hints in the middle of a conversation": one hint.\n')
        git(self.repo, "add", "-A")
        git(self.repo, "commit", "-q", "-m", "base")
        self.base = git(self.repo, "rev-parse", "HEAD")

    def run_report(self, *extra):
        git(self.repo, "add", "-A")
        git(self.repo, "commit", "-q", "-m", "change")
        head = git(self.repo, "rev-parse", "HEAD")
        return subprocess.run([sys.executable, os.path.join(HERE, "gate.py"), self.base, head,
                               "--no-script-checks", *extra], capture_output=True, encoding="utf-8",
                              env={**os.environ, "GATE_REPO": self.repo})

    def test_c4_lists_the_tests_that_reach_the_change_and_names_no_tier(self):
        put(self.repo, SKILL, "# Skill\n\n## A. Hints in the middle of a conversation\n\nGive two hints.\n")
        run = self.run_report()
        self.assertEqual(run.returncode, 0, run.stderr)
        self.assertIn("hint-test", run.stdout)
        self.assertNotIn("tier", run.stdout.lower())

    def test_c4_the_json_report_has_no_tier_either(self):
        put(self.repo, SKILL, "# Skill\n\n## A. Hints in the middle of a conversation\n\nGive two hints.\n")
        out = json.loads(self.run_report("--json").stdout)
        self.assertIn("hint-test", out["tests_reached"])
        self.assertEqual([k for k in out if "tier" in k.lower() or "merge" in k.lower()], [])

    def test_c4_a_large_change_is_not_capped_and_a_finding_fails_nothing(self):
        put(self.repo, "loop/big.md", "line\n" * 800 + "write to someone@real-site.org\n")
        run = self.run_report()
        self.assertEqual(run.returncode, 0, run.stderr)
        self.assertIn("adds an email address", run.stdout)   # still reported
        self.assertNotIn("cap", run.stdout.lower())
        self.assertNotIn("tier", run.stdout.lower())


if __name__ == "__main__":
    unittest.main()
