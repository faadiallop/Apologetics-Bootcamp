"""check_member_names: a name the website gives the member must be in neither the BSB nor the materials, since the
website takes every use of it out of his lines (site/src/member-name.ts)."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import checks  # noqa: E402


class Report:
    def __init__(self):
        self.rows = []

    def add(self, status, name, text):
        self.rows.append((status, name, text))


class MemberNames(unittest.TestCase):
    def test_reads_the_names_from_the_site(self):
        names = checks.member_names()
        self.assertIn("Gary", names)
        self.assertGreaterEqual(len(names), 18)

    def test_passes_when_no_name_is_in_scripture(self):
        report = Report()
        checks.check_member_names(report, {"Genesis": [["In the beginning God created the heavens and the earth."]]})
        self.assertEqual(report.rows[0][0], "PASS")

    def test_fails_a_name_that_scripture_uses(self):
        report = Report()
        checks.check_member_names(report, {"Genesis": [["And Gary went up to the hill."]]})
        self.assertEqual(report.rows[0][0], "FAIL")
        self.assertIn("Gary", report.rows[0][2])


if __name__ == "__main__":
    unittest.main()
