"""Test of the training plans (#277, C4): no training plan file calls the person the trainee
talks with his "opponent"; the skill calls him the member.
Run: python3 -m unittest discover -s measure -p 'test_*.py'"""
import glob
import os
import re
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOPS = os.path.join(ROOT, "skills", "apologetics-boot-camp", "sops")
WORD = re.compile(r"\bopponents?\b", re.IGNORECASE)


class NoOpponent(unittest.TestCase):
    def test_c4_no_training_plan_file_uses_the_word_opponent(self):
        files = sorted(glob.glob(os.path.join(SOPS, "21-training-plans*.md")))
        self.assertEqual(len(files), 6, "the shared plan and the five group plans")
        found = []
        for path in files:
            with open(path, encoding="utf-8") as f:
                for n, line in enumerate(f, 1):
                    if WORD.search(line):
                        found.append(f"{os.path.basename(path)}:{n}")
        self.assertEqual(found, [])


SAYS_THE_FLAW = re.compile(
    r"\bto the coach\b|\b(say|says|saying|name|names|naming|state|states|tell|tells)\b[^|.]*\bthe flaw\b",
    re.IGNORECASE)


class FlawShownByTheQuestion(unittest.TestCase):
    def test_c18_no_plan_asks_him_to_say_the_flaw_before_the_question(self):
        """D2, C18: the flaw is shown by the question he asks; no plan has him say it to the coach first."""
        files = sorted(glob.glob(os.path.join(SOPS, "21-training-plans*.md")))
        found = []
        rows = 0
        for path in files:
            with open(path, encoding="utf-8") as f:
                for n, line in enumerate(f, 1):
                    if re.match(r"\|\s*9\. Find the flaw", line):
                        rows += 1
                        if SAYS_THE_FLAW.search(line):
                            found.append(f"{os.path.basename(path)}:{n}")
        self.assertEqual(rows, 5, "each group's plan has its Find the flaw row")
        self.assertEqual(found, [])


if __name__ == "__main__":
    unittest.main()
