"""The skill's sample lessons show a lesson at its plainest (Dec 23, 2026): the four things, with no caution, so the
coach is not led to add one each time. A lesson may take one short line on what the tactic replaces (the owner, Dec
23, 2026), but the samples model none. The sample for asking for his reasons said "so you don't argue back",
the usual miss the skill's table names for that tactic, and in three runs of three the coach copied it and
failed teaches-a-new-tactic-first/07.

Run: python3 -m unittest discover -s measure -p 'test_*.py'
"""
import os
import re
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import coverage  # noqa: E402

SKILL = os.path.join(coverage.ROOT, "skills", "apologetics-boot-camp", "SKILL.md")
# Each sample lesson by its opening, the table row of its tactic, and the words that would name the row's
# usual miss in a lesson.
LESSONS = {
    "Next, asking for his reasons.": ("Step 2, burden of proof", ("argu", "are you sure")),
    "Now, finding out what he means.": ("Step 1, gather", ("answer", "before you understand", "aren't")),
}
CAUTIONS = ("don't", "do not", "never", "avoid", "instead of")


def text():
    with open(SKILL, encoding="utf-8") as f:
        return f.read()


def lesson(skill, opening):
    """The sample lesson that opens with these words, up to its closing question."""
    found = re.search(re.escape(opening) + r'.*?\?"', skill, re.S)
    if not found:
        raise AssertionError(f"no sample lesson opens with {opening!r}")
    return found.group(0)


def usual_miss(skill, row):
    line = next((l for l in skill.split("\n") if l.startswith(f"| {row}")), None)
    if line is None:
        raise AssertionError(f"the table has no row {row!r}")
    return line.rstrip(" |").rsplit("|", 1)[1].lower()


class SampleLessons(unittest.TestCase):
    def test_no_sample_lesson_names_its_tactics_usual_miss(self):
        skill = text()
        for opening, (row, words) in LESSONS.items():
            miss = usual_miss(skill, row)
            said = lesson(skill, opening).lower()
            for word in words:
                self.assertIn(word.split()[0][:4], miss, f"{word!r} is not of the usual miss of {row}: {miss}")
                self.assertNotIn(word, said, f"the sample {opening!r} names the usual miss ({word!r})")

    def test_no_sample_lesson_gives_a_caution(self):
        skill = text()
        for opening in LESSONS:
            said = lesson(skill, opening).lower()
            for word in CAUTIONS:
                self.assertNotIn(word, said, f"the sample {opening!r} gives a caution ({word!r})")


if __name__ == "__main__":
    unittest.main()
