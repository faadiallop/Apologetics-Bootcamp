"""Tests of what runs after a merge (measure/after_merge.py). Run: python3 -m unittest discover -s measure -p 'test_*.py'"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import after_merge as A  # noqa: E402

BLUEPRINT = {"labels": [{"name": "mason-blueprint"}], "body": "## What and why\n\nWhy.\n\nSpending cap: $6\n\n### T1: a slice\n"}
TICKET = {"labels": [{"name": "mason-ticket"}], "body": "Blueprint: #7\nSpending cap: $99\n"}


class Agreed(unittest.TestCase):
    def cap(self, body, issues):
        return A.agreed([body], issues.__getitem__)

    def test_the_blueprints_line_is_the_amount(self):
        self.assertEqual(self.cap("Closes #7\nCloses #8", {7: BLUEPRINT, 8: TICKET}), 6)

    def test_with_no_blueprint_or_no_line_nothing_is_agreed(self):
        self.assertIsNone(self.cap("Closes #8", {8: TICKET}))
        self.assertIsNone(self.cap("See #7", {7: BLUEPRINT}))
        self.assertIsNone(self.cap(None, {}))
        self.assertIsNone(self.cap("Closes #7", {7: dict(BLUEPRINT, body="capped at $8 in all")}))


class Pick(unittest.TestCase):
    def test_the_tests_it_runs_fit_what_the_runner_will_start(self):
        reached = {f"t{n:02}": ["its group's 10-islam.md changed"] for n in range(13)}
        tests, left = A.pick(reached, 6.0)
        self.assertEqual((len(tests), left), (13, []))
        tests, left = A.pick(reached, 3.5)
        self.assertEqual((len(tests), len(left)), (4, 9))
        self.assertEqual(A.pick(reached, 0.5)[0], [])

    def test_a_test_whose_own_part_changed_comes_first(self):
        reached = {"a": ["every group reads 21-training-plans.md"], "z": ['guards "The round", which changed']}
        self.assertEqual(A.pick(reached, 0.9), (["z"], ["a"]))


if __name__ == "__main__":
    unittest.main()
