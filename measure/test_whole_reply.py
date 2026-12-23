"""At a release, before the measure is paid for, the judge is asked whether one kept reply meets every statement
of each test whose statements or judge changed (Dec 23, 2026: in three tests, two statements asked for things no
one reply could do together, and each was found by paying for a release). Nothing is sent.

Run: python3 -m unittest discover -s measure -p 'test_*.py'
"""
import os
import re
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import release  # noqa: E402

ROOT = release.ROOT


def workflow(name):
    with open(os.path.join(ROOT, ".github", "workflows", name), encoding="utf-8") as f:
        return f.read()


def job(text, name):
    start = text.index(f"\n  {name}:\n")
    end = re.search(r"\n  [a-z-]+:\n", text[start + 1:])
    return text[start:start + 1 + end.start()] if end else text[start:]


class WhichTests(unittest.TestCase):
    def plan(self, *files):
        with mock.patch.object(release, "changed", lambda base, head: list(files)):
            return release.whole("a", "b")

    def test_a_test_whose_folder_changed_is_asked_about(self):
        self.assertEqual(self.plan("measure/evals/b-test/graders/01-x.md", "measure/evals/a-test/case.yaml",
                                   "skills/apologetics-boot-camp/SKILL.md"), "a-test,b-test")

    def test_every_test_when_the_judge_changed(self):
        self.assertEqual(self.plan("measure/run_tests.py"), "all")
        self.assertEqual(self.plan("measure/pins.json"), "all")

    def test_none_when_no_test_or_judge_changed(self):
        self.assertEqual(self.plan("site/src/ending.ts", "measure/README.md"), "none")


class TheRelease(unittest.TestCase):
    def test_the_release_works_out_which_tests_to_ask_about(self):
        prior = job(workflow("release.yml"), "prior")
        self.assertIn("python3 measure/release.py whole origin/main", prior)
        self.assertIn("whole: ${{ steps.plan.outputs.whole }}", prior)

    def test_no_coach_runs_unless_one_reply_met_every_statement(self):
        text = workflow("release.yml")
        whole = job(text, "whole")
        self.assertIn("grader_check.py --whole", whole)
        self.assertNotIn("run_tests.py", whole)
        measure = job(text, "measure")
        self.assertRegex(measure, r"needs: \[[^\]]*\bwhole\b")
        self.assertIn("(needs.whole.result == 'success' || needs.whole.result == 'skipped')", measure)
        # The gate names the whole check when it stopped the release, rather than a measure that never ran.
        gate = job(text, "gate")
        self.assertRegex(gate, r"needs: \[[^\]]*\bwhole\b")
        self.assertIn("WHOLE: ${{ needs.whole.result }}", gate)
        self.assertIn('if [ "$WHOLE" != "success" ] && [ "$WHOLE" != "skipped" ]; then', gate)

if __name__ == "__main__":
    unittest.main()
