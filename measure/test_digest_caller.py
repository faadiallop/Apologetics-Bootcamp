"""The weekly digest's caller names files that are here, so that a file which moves is not quietly left
out of what the owner is told. Run: python3 -m unittest discover -s measure -p 'test_*.py'"""
import fnmatch
import os
import re
import subprocess
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CALLER = os.path.join(ROOT, ".github", "workflows", "mason-digest.yml")


class DigestCaller(unittest.TestCase):
    def setUp(self):
        with open(CALLER, encoding="utf-8") as f:
            self.text = f.read()

    def test_every_file_it_watches_is_here(self):
        files = subprocess.run(["git", "-C", ROOT, "ls-files"], check=True, capture_output=True,
                               encoding="utf-8").stdout.splitlines()
        watched = [g for block in re.findall(r"(?m)^      (?:teaching|tests): \|\n((?:        .+\n)+)", self.text)
                   for g in block.split()]
        self.assertGreater(len(watched), 10)
        for glob in watched:
            self.assertTrue(any(fnmatch.fnmatchcase(f, glob.lstrip("!")) for f in files), f"{glob} matches no file")

    def test_it_can_open_an_issue_and_write_nothing_else(self):
        self.assertEqual(re.findall(r"(?m)^\s+([a-z-]+): write\s*$", self.text), ["issues"])


if __name__ == "__main__":
    unittest.main()
