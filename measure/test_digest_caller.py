"""The weekly digest's caller watches files that are here and every standing file, so that what the owner is
told leaves nothing out unseen. Run: python3 -m unittest discover -s measure -p 'test_*.py'"""
import fnmatch
import os
import re
import subprocess
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import standing  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CALLER = os.path.join(ROOT, ".github", "workflows", "mason-digest.yml")


class DigestCaller(unittest.TestCase):
    def setUp(self):
        with open(CALLER, encoding="utf-8") as f:
            text = f.read()
        self.lists = {name: block.split() for name, block in
                      re.findall(r"(?m)^      (teaching|tests): \|\n((?:        .+\n)+)", text)}
        self.files = subprocess.run(["git", "-C", ROOT, "ls-files"], check=True, capture_output=True,
                                    encoding="utf-8").stdout.splitlines()

    def test_every_file_it_watches_is_here(self):
        for glob in self.lists["teaching"] + self.lists["tests"]:
            if not glob.startswith("+"):
                self.assertTrue(any(fnmatch.fnmatchcase(f, glob.lstrip("!")) for f in self.files), f"{glob} matches no file")

    def test_it_watches_every_standing_file(self):
        globs = [g.lstrip("+") for g in self.lists["tests"]]
        for path in filter(standing.is_standing, self.files):
            self.assertTrue(any(fnmatch.fnmatchcase(path, g) for g in globs), f"{path} is not watched")


if __name__ == "__main__":
    unittest.main()
