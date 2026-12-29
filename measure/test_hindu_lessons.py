"""The Hindu lessons teach what the training plan asks for before it asks, one question at a time (fixed/README.md, "Rules
for every piece"; SKILL.md, "Two paths"). Older checks in three other groups still ask two things, so this reads the
Hindu lessons alone."""
import os
import re
import unittest

import fixed_pieces
from test_fixed_openings import SOPS, said_whole, the_sentence

HINDUISM = os.path.join(SOPS, "hinduism")


def lines(field):
    """[(piece, its line)] for the "say" or "check" line of each lesson, in the order he hears them."""
    with open(os.path.join(HINDUISM, "fixed-pieces.md"), encoding="utf-8") as f:
        pieces = fixed_pieces.parse(f.read())[1]
    return [(name, line[len(field) + 2:]) for name, body in pieces for line in body if line.startswith(field + ": ")]


# A second question joined to the first: "What do you grant, and what do you ask?" A verb alone joins one only after a comma,
# since "who prays and is sorry" asks nothing more.
TWO = re.compile(r"\b(?:and|or) (?:to |of |for )?(?:what|which|who|whom|whose|when|where|why|how)\b|, (?:and|or) (?:can|does|did|do|is|are)\b", re.IGNORECASE)


class HinduLessons(unittest.TestCase):
    def test_each_check_asks_one_thing(self):
        self.assertTrue(TWO.search("What do you grant, and what do you ask?"))
        asked = [(name, re.sub(r'"[^"]*"', "", check)) for name, check in lines("check")]
        self.assertEqual([name for name, check in asked if TWO.search(check) or check.count("?") > 1], [])

    def test_he_is_taught_the_plans_terms_and_limits_before_his_first_tactic(self):
        """Stage 1 asks him for five terms, and every stage marks him down for speaking as if Krishna could forgive. The
        background is only for one who asks for it, so it doesn't count."""
        with open(os.path.join(HINDUISM, "21-training-plans-hinduism.md"), encoding="utf-8") as f:
            terms = re.search(r"the terms \(([^)]+)\)", f.read()).group(1).split(", ")
        self.assertGreaterEqual(len(terms), 5)
        heard = " ".join(say for name, say in lines("say") if re.match(r"foundation|know-them|argument", name)).lower()
        # "A guru is a teacher ...", "their word for it is moksha": a lesson says what the term means, and does more than use it.
        untold = [term for term in terms if not re.search(rf"\b{term}(?:,| (?:is|means|says|teaches)\b)|\b(?:is|call(?:s|ed)?(?: it)?) {term}\b", heard, re.IGNORECASE)]
        limits = ("your book says", "a god or a guru")  # the plan, "What he must not say"
        self.assertEqual(untold + [limit for limit in limits if limit not in heard], [])

    def test_the_lesson_on_the_argument_says_it_whole(self):
        self.assertTrue(said_whole(the_sentence(HINDUISM), dict(lines("say"))["argument-1"]))


if __name__ == "__main__":
    unittest.main()
