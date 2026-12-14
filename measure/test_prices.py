import json
import os
import re
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import run_tests  # noqa: E402


class PricesFromADatedFile(unittest.TestCase):
    """C1: measure/prices.json holds the prices run_tests.py uses, with as_of and source."""

    def setUp(self):
        with open(os.path.join(HERE, "prices.json"), encoding="utf-8") as f:
            self.file = json.load(f)

    def test_c1_the_file_says_when_and_where_its_prices_come_from(self):
        self.assertRegex(self.file.get("as_of", ""), re.compile(r"\A\d{4}-\d{2}\Z"))
        self.assertTrue(str(self.file.get("source", "")).strip())

    def test_c1_run_tests_uses_the_files_price_for_each_model(self):
        self.assertEqual(run_tests.PRICES, self.file["models"])


if __name__ == "__main__":
    unittest.main()
