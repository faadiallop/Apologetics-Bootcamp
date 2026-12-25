"""The Hindu scriptures are quoted word for word, each from one named edition. hindu-verses.json holds the verses that
the materials quote, and says which edition each was read in."""
import json
import os
import re
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
HINDUISM = os.path.join(os.path.dirname(HERE), "skills", "apologetics-boot-camp", "sops", "hinduism")


def read(*parts):
    with open(os.path.join(*parts), encoding="utf-8") as f:
        return f.read()


def words(text):
    text = re.sub(r"(?<!\w)'|'(?!\w)", " ", text.replace("’", "'"))  # quotation marks go, apostrophes stay
    return " ".join(re.sub(r"[^\w\s']", " ", text).split()).lower()


BOOKS = json.loads(read(HERE, "hindu-verses.json"))
VERSES = {f"{name} {ref}": words(v) for name, book in BOOKS.items() for ref, v in book["verses"].items()}

# A quotation with its verse named after it: "…" (Gita 18:66), or "…" ([Bhagavata Purana 9.9.5](link)).
QUOTED = re.compile(r'"([^"]+)"\s*\(\[?((?:' + "|".join(BOOKS) + r") \d+(?:[:.]\d+)+)")

# A member's row whose source is a verse of our edition: | 3 | … "…" | Gita 18:66, tr. Swarupananda (row 3) |.
SOURCED = re.compile(r"\s*(Gita \d+:\d+), \[?tr\. (?:Swami )?Swarupananda")

# What the fixed pieces quote, which are heard and so name no reference beside the words.
FIXED = {
    "Brihadaranyaka Upanishad 4.4.5": ["whatever deed he does, that he will reap"],
    "Gita 11:44": ["I crave Thy forgiveness, Lord adorable"],
    "Gita 18:66": ["I will liberate thee from all sins; grieve not"],
    "Bhagavata Purana 9.9.5": ["When all these sinful reactions accumulate in me, how shall I become free from them?"],
}


def misquoted(text):
    """Quotations followed by the reference of a Hindu verse whose words are not that verse's."""
    bad = []
    for line in text.splitlines():
        cells = line.split("|") if re.match(r"\| \d+ \|", line) else None
        ours = "|".join(cells[4:]) if cells else line  # a member's own words are his, in whatever version he uses
        quoted = QUOTED.findall(ours)
        source = cells and SOURCED.match(cells[3])
        if source:
            quoted += [(quote, source[1]) for quote in re.findall(r'"([^"]+)"', cells[2])]
        for quote, ref in quoted:
            if not all(words(part) in VERSES.get(ref, "") for part in quote.split("…")):
                bad.append(f'"{quote}" ({ref})')
    return bad


class HinduQuotes(unittest.TestCase):
    def test_finds_a_changed_word_and_a_verse_not_listed(self):
        for wrong in ('"I shall liberate thee from all sins" (Gita 18:66)', '"grieve not" (Gita 1:1)',
                      '"how shall I be free of them?" ([Bhagavata Purana 9.9.5](https://example.org))',
                      '| 3 | "I shall liberate thee." | Gita 18:66, tr. Swarupananda (row 3) | Ask. |'):
            with self.subTest(wrong):
                self.assertEqual(len(misquoted(wrong)), 1)
        self.assertEqual(misquoted('"take refuge in Me alone… grieve not" (Gita 18:66)'), [])
        self.assertEqual(misquoted('| 4 | "Surrender unto Me." | Prabhupada, on Gita 18:66 | Ask. |'), [])

    def test_every_referenced_quotation_is_its_editions(self):
        for name in ("16-hinduism.md", "20-response-bank-hinduism.md", "21-training-plans-hinduism.md"):
            with self.subTest(name):
                self.assertEqual(misquoted(read(HINDUISM, name)), [])

    def test_the_sop_quotes_the_verses_it_rests_on(self):
        refs = {ref for _, ref in QUOTED.findall(read(HINDUISM, "16-hinduism.md"))}
        self.assertLessEqual({"Brihadaranyaka Upanishad 4.4.5", "Gita 11:44", "Gita 18:66"}, refs)

    def test_the_sop_names_the_edition_of_the_gita(self):
        line = next(l for l in read(HINDUISM, "16-hinduism.md").splitlines() if l.startswith("| Editions quoted |"))
        self.assertIn("Swarupananda", line)
        self.assertIn("Swarupananda", BOOKS["Gita"]["edition"])

    def test_the_fixed_pieces_quote_the_same_words(self):
        said = read(HINDUISM, "fixed-pieces.md").lower()
        for ref, quotes in FIXED.items():
            for quote in quotes:
                with self.subTest(quote):
                    self.assertIn(words(quote), VERSES[ref])
                    self.assertIn('"' + quote.lower(), said)


if __name__ == "__main__":
    unittest.main()
