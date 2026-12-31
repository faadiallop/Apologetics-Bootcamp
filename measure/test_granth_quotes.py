"""The Guru Granth Sahib is quoted word for word and by its page. A page (ang) holds the same lines in every full copy,
so a Sikh friend can find each one on his phone. The English is Dr. Sant Singh Khalsa's and is credited to him; the lines
we quote are in granth-verses.json, and no others, because the words are his and not ours."""
import json
import os
import re
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SIKHISM = os.path.join(ROOT, "skills", "apologetics-boot-camp", "sops", "sikhism")
BANKS = ("20-response-bank-sikhism.md", "22-more-responses-sikhism.md")
WRITTEN = ("16-sikhism.md", *BANKS, "21-training-plans-sikhism.md")
CREDIT = "Dr. Sant Singh Khalsa"


def read(*parts):
    with open(os.path.join(*parts), encoding="utf-8") as f:
        return f.read()


def words(text):
    return " ".join(re.sub(r"[^\w\s']", " ", text.replace("’", "'")).split()).lower()


VERSES = json.loads(read(HERE, "granth-verses.json"))
LINES = {int(page): [words(p) for p in passages] for page, passages in VERSES["pages"].items()}

# A quotation with its page named after it: "…" (Granth, p. 261). An ellipsis leaves out words of the same passage.
QUOTED = re.compile(r'"([^"]+)"\s*\(Granth, p\. (\d+)')
# The same inside a question to be asked aloud: "…, '…' …" (page 614).
ASKED = re.compile(r"'([A-Z][^()\n]*?[.?!])'[^()\n]*\(page (\d+)\)")


def stands_in(quote, passage):
    at = 0
    for part in quote.split("…"):
        found = f" {passage} ".find(f" {words(part)} ", at)
        if found < 0:
            return False
        at = found + len(words(part))
    return True


def on_page(quote, page):
    return any(stands_in(quote, passage) for passage in LINES.get(int(page), []))


def misquoted(text):
    return [f'"{quote}" (p. {page})' for quote, page in QUOTED.findall(text) + ASKED.findall(text) if not on_page(quote, page)]


def member_lines(bank):
    """What a member quotes, for each page that his row's third column names: | 2 | "…" | Granth, p. 260, Guru Arjan | … |.
    A row whose source gives the line in another translator's English says so ("renders it") and is left out."""
    lines = []
    for line in bank.splitlines():
        cells = line.split("|")
        if not re.match(r"\| \d+ \|", line) or "renders it" in cells[3]:
            continue
        for pages in re.findall(r"Granth, pp?\. (\d+(?:(?:, | and )\d+)*)", cells[3]):
            lines += [(page, re.findall(r'"([^"]+)"', cells[2])) for page in re.findall(r"\d+", pages)]
    return lines


class GranthQuotes(unittest.TestCase):
    def test_finds_a_changed_word_and_a_wrong_page(self):
        self.assertEqual(misquoted('"All my accounts have been torn up." (Granth, p. 614)'), [])
        self.assertEqual(misquoted('"All my accounts were torn up." (Granth, p. 614)'),
                         ['"All my accounts were torn up." (p. 614)'])
        self.assertEqual(misquoted('"All my accounts have been torn up." (Granth, p. 261)'),
                         ['"All my accounts have been torn up." (p. 261)'])

    def test_an_ellipsis_joins_words_of_one_passage_in_their_order(self):
        self.assertTrue(stands_in("a b … d", "a b c d"))
        self.assertFalse(stands_in("d … a", "a b c d"))
        self.assertFalse(stands_in("a … e", "a b c d"))

    def test_every_quotation_stands_on_the_page_named(self):
        for name in WRITTEN:
            with self.subTest(name):
                self.assertEqual(misquoted(read(SIKHISM, name)), [])

    def test_a_member_quotes_his_own_scripture_rightly(self):
        self.assertEqual(member_lines('| 2 | "a b" and "c" | Granth, pp. 4 and 473, Guru Nanak | "d" |'),
                         [("4", ["a b", "c"]), ("473", ["a b", "c"])])
        for name, more_than in zip(BANKS, (10, 5)):
            lines = member_lines(read(SIKHISM, name))
            self.assertGreater(len(lines), more_than)
            for page, quotes in lines:
                with self.subTest(name, page=page, quotes=quotes):
                    self.assertTrue(any(on_page(quote, page) for quote in quotes))

    def test_the_sop_quotes_the_lines_it_rests_on(self):
        """God's justice (553, 199), the account no one can clear (261, 1416, 4), the account torn up (614, 698, 816), what
        God puts up with (531), and the strongest answer (406)."""
        pages = {int(page) for _, page in QUOTED.findall(read(SIKHISM, "16-sikhism.md"))}
        self.assertLessEqual({553, 199, 261, 1416, 4, 614, 698, 816, 531, 406}, pages)

    def test_the_fixed_pieces_say_the_same_words(self):
        """They are heard, so the page is spoken before the words, as in: page two hundred sixty-one, "…"."""
        said = read(SIKHISM, "fixed-pieces.md")
        for page, quotes in VERSES["heard"].items():
            for quote in quotes:
                with self.subTest(quote):
                    self.assertTrue(on_page(quote, page))
                    self.assertIn(f'"{quote}', said)
        # One stands inside a question to be asked aloud, between single marks.
        self.assertIn("'He never errs; the justice of the True Lord is totally True.'", said)

    def test_a_page_spoken_aloud_is_the_page_of_the_line_beside_it(self):
        ones = ("- one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen "
                "seventeen eighteen nineteen").split()
        tens = "- - twenty thirty forty fifty sixty seventy eighty ninety".split()

        def spoken(n):
            for size, name in ((1000, " thousand"), (100, " hundred")):
                if n >= size:
                    return spoken(n // size) + name + (" " + spoken(n % size) if n % size else "")
            return ones[n] if n < 20 else tens[n // 10] + ("-" + ones[n % 10] if n % 10 else "")

        pages = {spoken(n): str(n) for n in range(1, 1431)}
        number = "|".join(sorted(pages, key=len, reverse=True))
        heard = {page: [quote.lower() for quote in quotes] for page, quotes in VERSES["heard"].items()}
        for line in read(SIKHISM, "fixed-pieces.md").lower().splitlines():
            said = [pages[n] for n in re.findall(rf"\bpage ({number})\b", line)]
            for page, quotes in heard.items():
                if said and any(f'"{quote}' in line for quote in quotes):
                    self.assertIn(page, said, line)
            for n, quote in re.findall(rf'\bpage ({number})\b[^".]*"([^"]+)"', line):
                self.assertTrue(any(q in quote for q in heard.get(pages[n], [])), line)
        # One piece has him learn three pages by heart, with no line quoted beside them, and then asks him for the first.
        three = read(SIKHISM, "fixed-pieces.md").split("\n## argument-21\n")[1].split("\n## ")[0]
        self.assertEqual([pages[n] for n in re.findall(rf"\bpage ({number})\b", three.lower())], ["614", "261", "553", "614"])
        self.assertIn("expect: That the accounts are torn up. (Page 261: no one can clear his own account. "
                      "Page 553: God's justice is wholly true.)", three)

    def test_only_what_is_quoted_is_copied(self):
        used = [q for name in WRITTEN for q in QUOTED.findall(read(SIKHISM, name))]
        used += [(quote, page) for name in BANKS for page, quotes in member_lines(read(SIKHISM, name)) for quote in quotes]
        for page, passages in LINES.items():
            self.assertLessEqual(page, 1430)
            for passage in passages:
                with self.subTest(page=page, passage=passage):
                    self.assertTrue(any(int(p) == page and stands_in(q, passage) for q, p in used))

    def test_the_credit_stands_where_the_words_are_used_and_where_trainees_see_it(self):
        for path in (os.path.join(SIKHISM, "16-sikhism.md"), os.path.join(ROOT, "site", "public", "index.html"),
                     os.path.join(ROOT, "README.md")):
            with self.subTest(path):
                line = next((l for l in read(path).splitlines() if CREDIT in l), "")
                self.assertIn("Guru Granth Sahib", line)
                self.assertIn("https://www.srigranth.org", line)


if __name__ == "__main__":
    unittest.main()
