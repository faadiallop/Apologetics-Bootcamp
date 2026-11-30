"""The measure's scripts read and write text as UTF-8 whatever the machine's code page.

Windows decodes with cp1252 by default, so a script that leaves the encoding to the
machine misreads Greek, Hebrew or an accented name there, though it works on Linux.
Run: python3 -m unittest discover -s measure -p 'test_*.py'
"""
import glob
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
# A machine whose default encoding is not UTF-8: ASCII here stands in for Windows' cp1252.
NOT_UTF8 = {**os.environ, "LC_ALL": "C", "LANG": "C", "PYTHONUTF8": "0", "PYTHONCOERCECLOCALE": "0",
            "PYTHONIOENCODING": ""}


def git(cwd, *args):
    subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@example.com", *args],
                   cwd=cwd, check=True, capture_output=True)


class Utf8(unittest.TestCase):
    def test_gate_reads_a_diff_with_greek_and_accents(self):
        with tempfile.TemporaryDirectory() as repo:
            git(repo, "init", "-q")
            os.makedirs(os.path.join(repo, "loop"))
            path = os.path.join(repo, "loop", "notes.md")
            with open(path, "w", encoding="utf-8") as f:
                f.write("first\n")
            git(repo, "add", ".")
            git(repo, "commit", "-qm", "first")
            with open(path, "a", encoding="utf-8") as f:
                f.write("Ἰησοῦς Χριστός, José, café\n")
            git(repo, "commit", "-qam", "second")
            out = subprocess.run([sys.executable, os.path.join(HERE, "gate.py"), "HEAD~1", "HEAD",
                                  "--json", "--no-script-checks"], capture_output=True,
                                 env={**NOT_UTF8, "GATE_REPO": repo})
        self.assertEqual(out.returncode, 0, out.stderr.decode("utf-8", "replace"))
        self.assertEqual(json.loads(out.stdout.decode("utf-8"))["files"], 1)

    def gate_on_checks(self, base_checks, head_checks):
        """gate.py with its script checks, on a repo whose measure/checks.py is the given source."""
        with tempfile.TemporaryDirectory() as repo:
            git(repo, "init", "-q")
            os.makedirs(os.path.join(repo, "measure"))
            for i, source in enumerate((base_checks, head_checks)):
                with open(os.path.join(repo, "measure", "checks.py"), "w", encoding="utf-8") as f:
                    f.write(source)
                git(repo, "add", ".")
                git(repo, "commit", "-qm", f"commit {i}")
            return subprocess.run([sys.executable, os.path.join(HERE, "gate.py"), "HEAD~1", "HEAD",
                                   "--json"], capture_output=True, env={**NOT_UTF8, "GATE_REPO": repo})

    def test_gate_reads_an_older_checks_py_that_prints_in_the_machines_code_page(self):
        """The base commit's checks.py may not set its own output to UTF-8; gate.py must still read it."""
        report = ('import json\nprint(json.dumps([{"check": "kjv", "status": "%s", "detail": "",'
                  ' "items": ["Ἰησοῦς, José"]}], ensure_ascii=False))\n')
        out = self.gate_on_checks(report % "PASS", report % "FAIL")
        self.assertEqual(out.returncode, 0, out.stderr.decode("utf-8", "replace"))
        holds = json.loads(out.stdout.decode("utf-8"))["holds"]
        self.assertIn("script check kjv gives a new FAIL: Ἰησοῦς, José", holds)

    def test_gate_fails_when_checks_py_gives_no_report(self):
        """A child that crashes prints nothing; that must not read as a commit with no findings."""
        report = 'import json\nprint(json.dumps([]))\n'
        out = self.gate_on_checks(report, "raise SystemExit('checks.py broke')\n")
        self.assertEqual(out.returncode, 1, out.stdout.decode("utf-8", "replace"))
        self.assertIn("gave no report (exit 1): checks.py broke", out.stderr.decode("utf-8"))

    def test_no_script_leaves_the_encoding_to_the_machine(self):
        """text=True and json.load(sys.stdin) decode with the machine's code page."""
        found = []
        for path in sorted(glob.glob(os.path.join(HERE, "*.py"))):
            if os.path.basename(path) == "test_utf8.py":
                continue
            with open(path, encoding="utf-8") as f:
                for n, line in enumerate(f, 1):
                    if re.search(r"\btext=True|\buniversal_newlines=True|json\.load\(sys\.stdin\)", line):
                        found.append(f"{os.path.basename(path)}:{n}: {line.strip()}")
        self.assertEqual(found, [], "use encoding=\"utf-8\" (or sys.stdin.buffer for JSON) instead")


if __name__ == "__main__":
    unittest.main()
