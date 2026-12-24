"""check_counted_claims: a member's line that counts verses lists them, or, pressed, he makes some up."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import checks  # noqa: E402

BANK = "| # | They say | Where seen | Reply and tactic |\n| --- | --- | --- | --- |\n| 1 | {} | here | Isa. 1:1; 2:2; 3:3 |\n"
SOP = "| They say | Reply | Support |\n| --- | --- | --- |\n| {} | no | Isa. 1:1 |\n"


class CountedClaims(unittest.TestCase):
    def missing(self, says, table=BANK):
        return checks.uncounted_claims("x", table.format(says))

    def test_fails_a_count_with_no_verses(self):
        self.assertEqual(self.missing('"Isaiah names Israel as God\'s servant six times before chapter 53."'),
                         ['x, 1: "six times", and 0 listed'])

    def test_fails_a_count_with_too_few(self):
        self.assertEqual(len(self.missing('"In three other places" (Isa. 41:8; 44:1).')), 1)

    def test_the_replys_verses_are_not_his(self):
        self.assertEqual(len(self.missing('"Two passages say so."')), 1)

    def test_passes_a_count_with_its_verses(self):
        self.assertEqual(self.missing("Six times (Isa. 41:8; 43:10; 44:1, 21; 45:4; 49:3)."), [])

    def test_counts_verses_of_any_book(self):
        self.assertEqual(self.missing("In three places (Q 2:79; 3:3; 5:48)."), [])
        self.assertEqual(self.missing("Two passages say so (Moroni 10:4; 2 Nephi 29:3)."), [])
        self.assertEqual(self.missing("Two passages say so (John 1:1; Jude 3)."), [])

    def test_counts_every_verse_of_a_range(self):
        self.assertEqual(checks.verses_named("44:1, 21; 45:4–6"), 5)
        self.assertEqual(checks.verses_named("52:13–53:12"), 2)
        self.assertEqual(self.missing("Three verses say so (Isa. 53:4-6)."), [])
        self.assertEqual(self.missing("Two verses say so (Q 2:79-80)."), [])
        self.assertEqual(len(self.missing("Four verses say so (Isa. 53:4-6).")), 1)

    def test_passes_what_counts_no_verses(self):
        for says in ("Two verses before, God says (49:3).", "There was no 66-book Bible.", "One or two men saw it.", "In Isaiah 53 the verses speak of Israel.", "We pray five times a day.", "Muslims pray five times daily."):
            self.assertEqual(self.missing(says), [], says)

    def test_reads_their_answers_too(self):
        self.assertEqual(len(self.missing('**"Paul says it five times."**', SOP)), 1)

    def test_the_materials_pass(self):
        report = checks.Report()
        checks.check_counted_claims(report)
        self.assertFalse(report.failed())


if __name__ == "__main__":
    unittest.main()
