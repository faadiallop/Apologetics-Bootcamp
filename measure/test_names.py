"""Tests of the privacy check on names (measure/names.py, measure/gate.py --names-only).

The hashes come from the site at each run (GET /api/name-hashes); here they are made
with names.make, which hashes as the site does (measure/name-vector.json).

Every name here is invented. Run: python3 -m unittest discover -s measure -p 'test_*.py'
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import names  # noqa: E402

INVENTED = "Thaddeus Quillfeather"


class Names(unittest.TestCase):
    def setUp(self):
        self.secret = names.load(json.dumps(names.make([INVENTED, "Owner (you)", "Site round"])))

    def test_the_name_is_found_however_it_is_written(self):
        for line in ["Thaddeus Quillfeather said so.", "THADDEUS  QUILLFEATHER", "thaddeus quillfeather's card",
                     "- Trainee: Thaddeus\tQuillfeather, week 3"]:
            self.assertTrue(names.has_name(line, self.secret), line)

    def test_accents_and_brackets_do_not_hide_a_name(self):
        secret = names.load(json.dumps(names.make(["José Ålvarez (from church)"])))
        self.assertTrue(names.has_name("Jose Alvarez asked about icons", secret))

    def test_part_of_a_name_or_another_name_is_not_held(self):
        for line in ["Thaddeus asked again.", "Quillfeather is a surname.", "Sam and Joel trained today.",
                     "Thaddeus Quill feather"]:
            self.assertFalse(names.has_name(line, self.secret), line)

    def test_the_owner_and_the_site_round_are_not_names(self):
        self.assertEqual(len(self.secret[1]), 1)
        self.assertFalse(names.has_name("Run the site round as the owner (you).", self.secret))

    def test_the_secret_holds_no_name(self):
        value = json.dumps(names.make([INVENTED]))
        self.assertNotIn("thaddeus", value.lower())
        self.assertNotIn("quillfeather", value.lower())

    def test_each_secret_has_its_own_salt(self):
        self.assertNotEqual(names.make([INVENTED])["hashes"], names.make([INVENTED])["hashes"])

    def test_no_secret_means_no_check(self):
        self.assertIsNone(names.load(""))

    def test_the_site_and_this_check_hash_alike(self):
        # site/src/names.ts meets the same vector in site/test/names.test.ts.
        with open(os.path.join(HERE, "name-vector.json"), encoding="utf-8") as f:
            vector = json.load(f)
        self.assertEqual(names.make(vector["names"], vector["salt"]),
                         {"salt": vector["salt"], "hashes": vector["hashes"]})
        for name, want in vector["words"].items():
            self.assertEqual(names.words(name), want, name)

    def test_a_listed_name_is_found_in_text_with_the_sites_hashes(self):
        with open(os.path.join(HERE, "name-vector.json"), encoding="utf-8") as f:
            vector = json.load(f)
        secret = names.load(json.dumps({"salt": vector["salt"], "hashes": vector["hashes"]}))
        for line in ["Then Jose Nunez asked again.", "mary jane o'neil's card", "Zoe D'Arcy trained."]:
            self.assertTrue(names.has_name(line, secret), line)


class Gate(unittest.TestCase):
    """gate.py --names-only on a small repo, as the privacy job runs it."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.repo = self.tmp.name
        self.git("init", "-q")
        self.write("notes.md", "Sam and Joel are invented trainees.\n")
        self.base = self.commit()

    def tearDown(self):
        self.tmp.cleanup()

    def git(self, *args):
        return subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@example.com", *args],
                              cwd=self.repo, capture_output=True, encoding="utf-8", check=True).stdout

    def write(self, path, text):
        with open(os.path.join(self.repo, path), "w", encoding="utf-8") as f:
            f.write(text)

    def commit(self):
        self.git("add", "-A")
        self.git("commit", "-q", "-m", "c")
        return self.git("rev-parse", "HEAD").strip()

    def gate(self, head, secret, *flags):
        env = dict(os.environ, GATE_REPO=self.repo, NAME_HASHES=secret)
        return subprocess.run([sys.executable, os.path.join(HERE, "gate.py"), self.base, head, "--names-only",
                               *flags], capture_output=True, encoding="utf-8", env=env)

    def test_a_change_adding_the_name_is_held_without_naming_it(self):
        self.write("notes.md", "Sam and Joel are invented trainees.\nThaddeus Quillfeather trained today.\n")
        out = self.gate(self.commit(), json.dumps(names.make([INVENTED])))
        self.assertEqual(out.returncode, 1, out.stdout + out.stderr)
        self.assertIn("notes.md:2 adds a name on the site's list of users", out.stdout)
        self.assertNotIn("Quillfeather", out.stdout)

    def test_invented_names_are_not_held(self):
        self.write("notes.md", "Sam and Joel are invented trainees.\nSam asked about Thaddeus the apostle.\n")
        out = self.gate(self.commit(), json.dumps(names.make([INVENTED])))
        self.assertEqual(out.returncode, 0, out.stdout + out.stderr)

    def test_without_the_secret_it_says_so_and_passes(self):
        self.write("notes.md", "Thaddeus Quillfeather trained today.\n")
        out = self.gate(self.commit(), "")
        self.assertEqual(out.returncode, 0, out.stdout + out.stderr)
        self.assertIn("not checked", out.stdout)

    def test_where_the_secret_is_required_a_missing_or_empty_one_fails(self):
        self.write("notes.md", "Thaddeus Quillfeather trained today.\n")
        head = self.commit()
        for secret in ["", "  "]:
            out = self.gate(head, secret, "--require-names")
            self.assertEqual(out.returncode, 1, out.stdout + out.stderr)
            self.assertIn("not checked", out.stdout)
        env = {k: v for k, v in os.environ.items() if k != names.ENV}
        out = subprocess.run([sys.executable, os.path.join(HERE, "gate.py"), self.base, head, "--names-only",
                              "--require-names"], capture_output=True, encoding="utf-8", env=dict(env, GATE_REPO=self.repo))
        self.assertEqual(out.returncode, 1, out.stdout + out.stderr)

    def test_where_the_secret_is_required_and_set_a_clean_change_passes(self):
        self.write("notes.md", "Sam and Joel are invented trainees.\nSam trained today.\n")
        out = self.gate(self.commit(), json.dumps(names.make([INVENTED])), "--require-names")
        self.assertEqual(out.returncode, 0, out.stdout + out.stderr)


if __name__ == "__main__":
    unittest.main()
