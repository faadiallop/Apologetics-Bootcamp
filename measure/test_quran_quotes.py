"""The Qur'an is quoted word for word. Talal Itani's licence (CC BY-ND 4.0) lets us use his translation only with no
word changed and with his credit, and Q 5:48 is Pickthall's, named. The verses are in quran-verses.json."""
import json
import os
import re
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ISLAM = os.path.join(ROOT, "skills", "apologetics-boot-camp", "sops", "islam")
CREDIT = "Translation by Talal Itani"


def read(*parts):
    with open(os.path.join(*parts), encoding="utf-8") as f:
        return f.read()


def words(text):
    return " ".join(re.sub(r"[^\w\s']", " ", text.replace("’", "'")).split()).lower()


VERSES = json.loads(read(HERE, "quran-verses.json"))
ITANI = {ref: words(v) for ref, v in VERSES["itani"].items()}

# A quotation with the first verse named after it: "…" (Q 5:47), or in the table of Qur'an verses "…" (4:157).
QUOTED = re.compile(r'"([^"]+)"\s*\((?:Q )?(\d+:\d+)')

# What the fixed pieces quote, which are heard and so name no reference beside the words.
FIXED = {
    "4:157": ["they did not kill him, nor did they crucify him"],
    "3:49": ["by Allah's leave"],
    "2:41": ["confirming what is with you", "what is with you"],
    "5:43": ["they have the Torah"],
    "5:47": ["So let the people of the Gospel rule according to what Allah revealed in it"],
    "5:68": ["You have no basis until you uphold the Torah, and the Gospel, and what is revealed to you from your Lord"],
    "7:157": ["whom they find mentioned in the Torah and the Gospel in their possession",
              "mentioned in the Torah and the Gospel in their possession", "in their possession"],
    "10:94": ["If you are in doubt about what We revealed to you, ask those who read the Scripture before you"],
}


def misquoted(text):
    """Quotations followed by a Qur'an reference whose words are not that verse's."""
    bad = []
    for line in text.splitlines():
        cells = line.split("|") if re.match(r"\| \d+ \|", line) else None
        ours = "|".join(cells[4:]) if cells else line  # a member's own words are his, in whatever version he uses
        for quote, ref in QUOTED.findall(ours):
            if ref not in ITANI or words(quote) not in ITANI[ref]:
                bad.append(f'"{quote}" (Q {ref})')
    return bad


class QuranQuotes(unittest.TestCase):
    def test_finds_a_changed_word(self):
        self.assertEqual(misquoted('"So let the people of the Gospel judge" (Q 5:47)'),
                         ['"So let the people of the Gospel judge" (Q 5:47)'])

    def test_every_referenced_quotation_is_itanis(self):
        for name in ("10-islam.md", "20-response-bank-islam.md", "21-training-plans-islam.md", "22-more-responses-islam.md"):
            with self.subTest(name):
                self.assertEqual(misquoted(read(ISLAM, name)), [])

    def test_the_sop_quotes_the_verses_it_rests_on(self):
        refs = {ref for _, ref in QUOTED.findall(read(ISLAM, "10-islam.md"))}
        self.assertLessEqual({"2:41", "5:43", "5:47", "5:68", "7:157", "10:94"}, refs)

    def test_the_fixed_pieces_quote_the_same_words(self):
        said = read(ISLAM, "fixed-pieces.md").lower()
        for ref, quotes in FIXED.items():
            for quote in quotes:
                with self.subTest(quote):
                    self.assertIn(words(quote), ITANI[ref])
                    self.assertIn('"' + quote.lower(), said)

    def test_no_quotation_is_left_in_shakirs_words(self):
        for name in ("10-islam.md", "fixed-pieces.md"):
            self.assertNotRegex(read(ISLAM, name), r"Injeel|Shakir|low desires|written down with them in the")

    def test_a_watcher_over_it_is_pickthalls_and_named(self):
        self.assertIn(words("a watcher over it"), words(VERSES["pickthall"]["5:48"]))
        for name in ("10-islam.md", "fixed-pieces.md"):
            for line in read(ISLAM, name).splitlines():
                if '"a watcher over it' in line:
                    self.assertIn("Pickthall", line)

    def test_the_credit_stands_where_the_words_are_used_and_where_trainees_see_it(self):
        for path in (os.path.join(ISLAM, "10-islam.md"), os.path.join(ROOT, "site", "public", "index.html"),
                     os.path.join(ROOT, "README.md")):
            with self.subTest(path):
                line = next((l for l in read(path).splitlines() if CREDIT in l), "")
                self.assertIn("https://clearquran.com", line)
                self.assertIn("https://creativecommons.org/licenses/by-nd/4.0/", line)


if __name__ == "__main__":
    unittest.main()
