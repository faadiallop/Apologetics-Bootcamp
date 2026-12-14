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
        system_chars, message_chars, max_tokens = 3000, 9000, 2000
        for model, price in self.file["models"].items():
            with self.subTest(model=model):
                request = {"custom_id": "c1", "params": {
                    "model": model, "max_tokens": max_tokens, "system": "s" * system_chars,
                    "messages": [{"role": "user", "content": "m" * message_chars}]}}
                tokens_in = (system_chars + message_chars) / run_tests.ESTIMATE_CHARS_PER_TOKEN_LOW
                expected = run_tests.BATCH * (tokens_in * price["cache_write"] + max_tokens * price["output"]) / 1e6
                self.assertAlmostEqual(run_tests.most_cost([request]), expected, places=12)


if __name__ == "__main__":
    unittest.main()
