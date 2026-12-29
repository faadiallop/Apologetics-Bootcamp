"""A group's responses stand in two files, numbered as one: its bank (20-response-bank-<group>.md), which training reads, and
its further responses (22-more-responses-<group>.md), which practice alone is given on the site. Practice topics, tests and the
harvest log name a row by its number, so no number may stand for two rows.

Run: python3 -m unittest discover -s measure -p 'test_*.py'"""
import glob
import json
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import checks  # noqa: E402
import spanish  # noqa: E402

BANK = "## The Example: Example responses\n\n| # | They say | Where seen | Reply and tactic |\n| --- | --- | --- | --- |\n| 1 | One | A | B |\n| 2 | Two | A | B |\n\n## Debate questions\n\n| # | Question |\n| --- | --- |\n| 1 | Why? |\n"
MORE = "## The Example: more Example responses\n\n| # | They say | Where seen | Reply and tactic |\n| --- | --- | --- | --- |\n| 3 | Three | A | B |\n| 5 | Five | A | B |\n"


class RowNumbers(unittest.TestCase):
    def test_a_later_table_of_the_bank_has_numbers_of_its_own_and_a_row_taken_out_leaves_its_gap(self):
        self.assertEqual(checks.number_clashes(BANK, MORE), [])

    def test_finds_a_row_added_to_the_bank_with_a_number_that_the_second_file_has(self):
        found = checks.number_clashes(BANK.replace("| 2 | Two | A | B |", "| 2 | Two | A | B |\n| 3 | New | A | B |"), MORE)
        self.assertEqual(len(found), 1)
        self.assertRegex(found[0], r"\b3\b.*twice.*\b6\b")

    def test_finds_a_number_given_twice_in_one_file_and_one_out_of_order(self):
        self.assertEqual(len(checks.number_clashes(BANK, MORE + "| 5 | Again | A | B |\n")), 1)
        self.assertEqual(len(checks.number_clashes(BANK, MORE + "| 4 | Late | A | B |\n")), 1)

    def test_a_row_moved_into_the_bank_keeps_its_number(self):
        moved = BANK.replace("| 2 | Two | A | B |", "| 2 | Two | A | B |\n| 4 | Moved | A | B |")
        self.assertEqual(checks.number_clashes(moved, MORE), [])
        self.assertEqual(len(checks.number_clashes(moved, MORE.replace("| 5 |", "| 4 | Left | A | B |\n| 5 |"))), 1)
        self.assertEqual(len(checks.number_clashes(moved.replace("| 4 | Moved | A | B |", "| 4 | Moved | A | B |\n| 1 | Late | A | B |"), MORE)), 1)

    def test_finds_a_new_row_put_at_the_end_of_the_bank(self):
        new = BANK.replace("| 2 | Two | A | B |", "| 2 | Two | A | B |\n| 6 | New | A | B |")
        self.assertEqual(len(checks.number_clashes(new, MORE)), 1)

    def test_every_groups_numbers_are_its_own(self):
        report = checks.Report()
        checks.check_row_numbers(report)
        self.assertEqual([r["status"] for r in report.rows], ["PASS"], report.rows)
        self.assertGreater(len(glob.glob(os.path.join(checks.SOPS, "*", "22-more-responses-*.md"))), 0)


class TheVersesTheyCite(unittest.TestCase):
    """A practice's coach may hand the website a verse by its reference, so the list it speaks from has theirs too."""
    def test_are_in_the_websites_list_and_not_in_the_spanish_ones(self):
        with open(spanish.BSB_OUT, encoding="utf-8") as f:
            kept = json.load(f)
        held = spanish.bsb_dict(checks.load_bible())
        for group in spanish.BSB_GROUPS:
            path = os.path.join("sops", group, f"22-more-responses-{group}.md")
            cited = {f"{b} {c}:{v}" for b, c, v in spanish.cited([path], held)
                     if (b, c, v) not in spanish.DISPUTED and held[b].get(c, {}).get(v)}
            self.assertGreater(len(cited), 50, group)
            self.assertEqual(cited - set(kept["shared"]) - set(kept["groups"][group]), set(), group)
            self.assertNotIn(path.replace(os.sep, "/"), spanish.group_files(group))


if __name__ == "__main__":
    unittest.main()
