"""Blueprint #511, C20: the list of the Berean Standard Bible's text of every verse the group's and the shared
materials cite, which the website speaks from (site/verses/bsb.json), is written by the script that writes the Spanish
verse lists (measure/spanish.py, `checks.py --scripture`), for all seven groups, and the repo's checks fail when a list
lacks a verse the materials cite or differs from the Berean Standard Bible by a word. Run:
python3 -m unittest discover -s measure -p 'test_*.py'"""
import copy
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import checks  # noqa: E402
import spanish  # noqa: E402

LIST = os.path.join(checks.ROOT, "site", "verses", "bsb.json")
SEVEN = ["islam", "jehovahs-witnesses", "jewish-people", "atheism", "icon-veneration", "latter-day-saints", "hebrew-israelites"]


class BsbVerseList(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.bible = checks.load_bible()

    def written(self, directory):
        path = os.path.join(directory, "bsb.json")
        spanish.write_bsb(self.bible, path)
        with open(path, encoding="utf-8") as f:
            return path, json.load(f)

    def run_check(self, path):
        report = checks.Report()
        spanish.check_bsb(report, self.bible, path)
        return [r for r in report.rows if r["check"] == "bsb-verses" and r["status"] in ("PASS", "FAIL")][0]

    def test_the_script_writes_the_list_for_all_seven_groups_in_the_berean_text(self):
        with tempfile.TemporaryDirectory() as d:
            _, data = self.written(d)
        self.assertEqual(sorted(data["groups"]), sorted(SEVEN))
        self.assertTrue(data["shared"])
        for group in SEVEN:
            self.assertTrue(data["groups"][group], group)
        # Isaiah 53:5 is cited by the shared materials too, so it is kept in the shared list, in the BSB's words.
        self.assertEqual(data["shared"]["Isaiah 53:5"], "But He was pierced for our transgressions, He was crushed for our iniquities; the punishment that brought us peace was upon Him, and by His stripes we are healed.")

    def test_every_verse_the_materials_cite_is_in_the_list_the_repo_keeps(self):
        report = checks.Report()
        spanish.check_bsb(report, self.bible)
        row = [r for r in report.rows if r["check"] == "bsb-verses"][0]
        self.assertEqual(row["status"], "PASS", row)

    def test_the_repos_checks_pass_with_the_list_and_fail_when_it_lacks_a_verse(self):
        out = subprocess.run([sys.executable, os.path.join(HERE, "checks.py"), "--json"], capture_output=True, encoding="utf-8").stdout
        rows = [r for r in json.loads(out) if r["check"] == "bsb-verses"]
        self.assertTrue(rows and rows[0]["status"] == "PASS", rows)
        with tempfile.TemporaryDirectory() as d:
            path, data = self.written(d)
            self.assertEqual(self.run_check(path)["status"], "PASS")
            lacking = copy.deepcopy(data)
            gone = sorted(lacking["groups"]["islam"])[0]
            del lacking["groups"]["islam"][gone]
            with open(path, "w", encoding="utf-8") as f:
                json.dump(lacking, f)
            row = self.run_check(path)
            self.assertEqual(row["status"], "FAIL")
            self.assertTrue(any(gone in item for item in row["items"]), row)

    def test_the_repos_checks_fail_when_a_verse_differs_by_a_word(self):
        with tempfile.TemporaryDirectory() as d:
            path, data = self.written(d)
            altered = copy.deepcopy(data)
            ref = "Isaiah 53:5"
            altered["shared"][ref] = altered["shared"][ref].replace("pierced", "wounded")
            with open(path, "w", encoding="utf-8") as f:
                json.dump(altered, f)
            row = self.run_check(path)
            self.assertEqual(row["status"], "FAIL")
            self.assertTrue(any(ref in item for item in row["items"]), row)

    def test_a_group_missing_from_the_list_fails_the_check(self):
        with tempfile.TemporaryDirectory() as d:
            path, data = self.written(d)
            del data["groups"]["hebrew-israelites"]
            with open(path, "w", encoding="utf-8") as f:
                json.dump(data, f)
            self.assertEqual(self.run_check(path)["status"], "FAIL")

    def test_c19_c20_the_24_disputed_verses_are_left_out_and_the_check_fails_when_one_is_in(self):
        disputed = [f"Mark 16:{v}" for v in range(9, 21)] + ["John 7:53"] + [f"John 8:{v}" for v in range(1, 12)]
        self.assertEqual(len(disputed), 24)
        with tempfile.TemporaryDirectory() as d:
            path, data = self.written(d)
            held = set(data["shared"]).union(*[set(g) for g in data["groups"].values()])
            self.assertEqual([r for r in disputed if r in held], [])
            self.assertEqual(self.run_check(path)["status"], "PASS")
            with_one = copy.deepcopy(data)
            with_one["groups"]["islam"]["Mark 16:9"] = self.bible["Mark"][15][8]
            with open(path, "w", encoding="utf-8") as f:
                json.dump(with_one, f)
            row = self.run_check(path)
            self.assertEqual(row["status"], "FAIL")
            self.assertTrue(any("Mark 16:9" in item for item in row["items"]), row)
        kept = json.load(open(LIST, encoding="utf-8"))
        self.assertEqual([r for r in disputed if r in set(kept["shared"]).union(*[set(g) for g in kept["groups"].values()])], [])


if __name__ == "__main__":
    unittest.main()
