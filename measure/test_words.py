"""Test of the written rules (C7): the repo names no tier, except in the tests that check it is absent.
Run: python3 -m unittest discover -s measure -p 'test_*.py'"""
import os
import re
import subprocess
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORD = re.compile(r"\btier\b", re.IGNORECASE)
# Each of these asserts that the word is absent from what it checks.
ALLOWED = {"measure/test_gate.py", "measure/test_release.py", "measure/test_words.py"}


class NoTier(unittest.TestCase):
    def test_c7_a_whole_word_search_of_the_repo_finds_the_word_only_in_tests_that_check_it_is_absent(self):
        files = subprocess.run(["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"], cwd=ROOT,
                               capture_output=True, check=True).stdout.decode("utf-8").split("\0")
        found = []
        for name in filter(None, files):
            path = os.path.join(ROOT, name)
            if name in ALLOWED or not os.path.isfile(path):
                continue
            with open(path, "rb") as f:
                data = f.read()
            if b"\0" in data:
                continue
            for n, line in enumerate(data.decode("utf-8", "replace").splitlines(), 1):
                if WORD.search(line):
                    found.append(f"{name}:{n}")
        self.assertEqual(found, [])


if __name__ == "__main__":
    unittest.main()
