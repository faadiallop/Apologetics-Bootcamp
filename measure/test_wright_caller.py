"""C16 (ticket T6, blueprint faadiallop/foundations#119): this repo holds the caller of Wright's queue
workflow, and a start by hand runs its gate. The start itself can only be made on GitHub, after the
caller is on the default branch; this test checks the caller file's shape against what foundations'
README gives as the caller, so that the start can run. Run: python3 -m unittest discover -s measure -p 'test_*.py'"""
import os
import re
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CALLER = os.path.join(ROOT, ".github", "workflows", "wright.yml")


class WrightCaller(unittest.TestCase):
    def text(self):
        self.assertTrue(os.path.isfile(CALLER), "C16: .github/workflows/wright.yml is missing")
        with open(CALLER, encoding="utf-8") as f:
            return f.read()

    def test_c16_calls_the_queue_workflow_in_foundations(self):
        self.assertRegex(self.text(), r"(?m)^\s+uses: faadiallop/foundations/\.github/workflows/wright-build\.yml@main\s*$")

    def test_c16_starts_by_hand_and_on_labels(self):
        t = self.text()
        self.assertRegex(t, r"(?m)^\s+workflow_dispatch:")
        self.assertRegex(t, r"(?m)^\s+closed:")
        self.assertRegex(t, r"types: \[labeled, unlabeled\]")

    def test_c16_gives_the_permissions_and_secrets_the_workflow_needs(self):
        t = self.text()
        for line in ("contents: write", "pull-requests: write", "issues: write", "id-token: write"):
            self.assertIn(line, t)
        for secret in ("CLAUDE_CODE_OAUTH_TOKEN", "WRIGHT_START_TOKEN"):
            self.assertRegex(t, rf"{secret}: \$\{{\{{ secrets\.{secret} \}}\}}")

    def test_c16_instructions_name_the_workflow_and_its_secrets(self):
        with open(os.path.join(ROOT, "CLAUDE.md"), encoding="utf-8") as f:
            t = f.read()
        for needle in (".github/workflows/wright.yml", "CLAUDE_CODE_OAUTH_TOKEN", "WRIGHT_START_TOKEN"):
            self.assertIn(needle, t)


if __name__ == "__main__":
    unittest.main()
