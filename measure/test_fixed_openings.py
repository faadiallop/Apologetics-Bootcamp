"""Each group's openings give its argument as the one sentence its SOP gives, said whole (SKILL.md, B.2):
the same words in the same order, with no full stop splitting them. A draft that split it taught the
coach to split it (opens-for-a-beginner/02, Dec 9 and Dec 21, 2026)."""
import glob
import os
import re
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOPS = os.path.join(ROOT, "skills", "apologetics-boot-camp", "sops")


def words(text):
    return re.findall(r"[A-Za-z0-9']+", text.replace("\u2019", "'"))


def the_sentence(group_dir):
    sop = [p for p in glob.glob(os.path.join(group_dir, "1[0-9]-*.md"))][0]
    with open(sop, encoding="utf-8") as f:
        return re.search(r"\*\*The argument in one sentence\.\*\* (.+)", f.read()).group(1)


def openings(group_dir):
    with open(os.path.join(group_dir, "fixed-pieces.md"), encoding="utf-8") as f:
        text = f.read()
    return {name: re.search(rf"(?ms)^## {name}\n(.*?)(?=^## |\Z)", text).group(1)
            for name in ("opening-beginner", "opening-not-beginner")}


def said_whole(sentence, opening):
    """The sentence's words, in order and unbroken, within one sentence of the opening."""
    want = [w.lower() for w in words(sentence)]
    for piece in re.split(r"(?<=[.?!])\s+", opening):
        have = [w.lower() for w in words(piece)]
        if any(have[i:i + len(want)] == want for i in range(len(have) - len(want) + 1)):
            return True
    return False


class OpeningsSayTheArgumentWhole(unittest.TestCase):
    def test_every_groups_openings(self):
        groups = sorted(os.path.dirname(p) for p in glob.glob(os.path.join(SOPS, "*", "fixed-pieces.md")))
        self.assertTrue(groups)
        for group in groups:
            sentence = the_sentence(group)
            for name, text in openings(group).items():
                with self.subTest(group=os.path.basename(group), piece=name):
                    self.assertTrue(said_whole(sentence, text), sentence)

    def test_the_beginners_opening_offers_who_they_are_and_nothing_more(self):
        """It ends with the offer of background, with no account of what the background would cover (SKILL.md, B.2)."""
        for path in sorted(glob.glob(os.path.join(SOPS, "*", "fixed-pieces.md"))):
            offer = openings(os.path.dirname(path))["opening-beginner"].strip().splitlines()[-1]
            with self.subTest(group=os.path.basename(os.path.dirname(path))):
                self.assertRegex(offer.partition(" who ")[2], r"^(?:(?! are\b)[^?,])+ are\?$")

    def test_a_split_sentence_fails(self):
        self.assertFalse(said_whole("He came, and he saw; so he won.", "He came, and he saw. So he won."))
        self.assertTrue(said_whole("He came (at dawn), and he saw.", "First this. He came: at dawn, and he saw."))
