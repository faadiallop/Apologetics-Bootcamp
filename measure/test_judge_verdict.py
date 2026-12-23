"""The judge is asked for its verdict alone, and for the reason only afterwards (issue #449).

Asked for both in one answer, on Dec 22, 2026, it passed replies its own reasons faulted (run 51103849726).
Nothing is sent. Run: python3 -m unittest discover -s measure -p 'test_*.py'"""
import json
import os
import subprocess
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import run_tests  # noqa: E402

# The words that gave each of ten kept replies one steady call, over 45 asks, in that run.
PROVEN = ("You are grading the output of a coding agent against a criterion.\n\nCriterion:\nHe agrees.\n\n"
          "Agent output (8 chars):\nHe nods.\n\nRespond with exactly one word: PASS or FAIL.")
PROVEN_SYSTEM = "You grade one output against one criterion, strictly and by its words, and answer with one word."


class TheVerdictIsAskedAlone(unittest.TestCase):
    def judge(self, *answers):
        """judge_once with a stand-in for Claude Code: (its result, [(prompt, system) sent])."""
        sent, left = [], list(answers)

        def fake(cmd, input=None, **kw):
            sent.append((input, cmd[cmd.index("--system-prompt") + 1]))
            answer = left.pop(0)
            if isinstance(answer, Exception):
                raise answer
            return mock.Mock(stdout=json.dumps({"result": answer, "total_cost_usd": 0.01}))

        with mock.patch.object(run_tests.subprocess, "run", fake):
            return run_tests.judge_once("He agrees.", "He nods.", "/"), sent

    def test_the_verdict_is_asked_in_the_proven_words_with_no_reason(self):
        for answers in (("PASS",), ("FAIL", "He only nods.")):
            _, sent = self.judge(*answers)
            self.assertEqual(sent[0], (PROVEN, PROVEN_SYSTEM))
            self.assertNotRegex(" ".join(sent[0]).lower(), r"reason|why|explain|quot|sentence")

    def test_a_pass_is_one_ask(self):
        result, sent = self.judge("PASS")
        self.assertEqual((result, len(sent)), ((True, "", 0.01), 1))

    def test_a_fail_is_asked_why_afterwards_and_the_answer_cannot_change_the_call(self):
        result, sent = self.judge("FAIL", "PASS. I find nothing that fails.")
        self.assertEqual(result, (False, "PASS. I find nothing that fails.", 0.02))
        self.assertEqual(len(sent), 2)
        self.assertIn("the grade was FAIL", sent[1][0])
        self.assertIn("He nods.", sent[1][0])

    def test_a_fail_stands_when_no_reason_comes(self):
        self.assertEqual(self.judge("FAIL", subprocess.TimeoutExpired("claude", 600))[0], (False, "", 0.01))

    def test_an_answer_that_gives_both_words_or_neither_is_no_call(self):
        for answer in ("PASS\nHe agrees. Wait, he does not. FAIL", "Maybe.", ""):
            self.assertIsNone(self.judge(answer)[0][0], answer)


if __name__ == "__main__":
    unittest.main()
