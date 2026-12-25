"""A test whose statement lists what a bank records must have been read against the whole bank, its further responses too.

The judge does not see the bank, so such a statement lists the answers it holds. When the bank grew and the list did
not, a member failed for an answer of his own bank, and a whole release was paid for to find it (run 51732711307).

Run: python3 -m unittest discover -s measure -p 'test_*.py'
"""
import glob
import json
import os
import re
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SOPS = os.path.join(HERE, "..", "skills", "apologetics-boot-camp", "sops")
LISTS = json.load(open(os.path.join(HERE, "recorded-lists.json"), encoding="utf-8"))["tests"]


def last_row(group):
    files = [os.path.join(SOPS, group, f"{name}-{group}.md") for name in ("20-response-bank", "22-more-responses")]
    text = "\n".join(open(path, encoding="utf-8").read() for path in files if os.path.exists(path))
    return max(int(n) for n in re.findall(r"^\| *(\d+) *\|", text, re.M))


class RecordedLists(unittest.TestCase):
    def test_every_test_that_lists_a_record_is_named(self):
        listing = {path.split(os.sep)[-3] for path in glob.glob(os.path.join(HERE, "evals", "*", "graders", "*.md"))
                   if "You do not see the record" in open(path, encoding="utf-8").read()}
        self.assertEqual(listing, set(LISTS))

    def test_each_list_was_read_against_the_banks_last_row(self):
        for test, read in LISTS.items():
            with self.subTest(test=test):
                self.assertEqual(last_row(read["group"]), read["read_to_row"],
                                 f"{read['group']}'s bank has rows that the list in {test} was never read against: "
                                 "add those that answer its question, then raise read_to_row in recorded-lists.json")


if __name__ == "__main__":
    unittest.main()
