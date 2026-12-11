"""Constraints the workflows' comments once stated, held as checks. Run: python3 -m unittest discover -s measure -p 'test_*.py'"""
import os
import re
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORKFLOWS = os.path.join(ROOT, ".github", "workflows")


def text(name):
    with open(os.path.join(WORKFLOWS, name), encoding="utf-8") as f:
        return f.read()


def pull_request_target_workflows():
    names = [n for n in sorted(os.listdir(WORKFLOWS)) if n.endswith(".yml")]
    return [n for n in names if re.search(r"(?m)^  pull_request_target:", text(n))]


class PullRequestTargetGuards(unittest.TestCase):
    def test_there_are_such_workflows(self):
        self.assertTrue(pull_request_target_workflows())

    def test_none_checks_out_the_pull_requests_own_code(self):
        for name in pull_request_target_workflows():
            for line in text(name).splitlines():
                if re.match(r"\s+ref:", line):
                    self.assertNotRegex(line, r"pull_request\.head|head_ref|refs/pull",
                                        f"{name} checks out the pull request's code beside secrets: {line.strip()}")

    def test_none_has_a_write_permission_on_the_token(self):
        for name in pull_request_target_workflows():
            self.assertNotRegex(text(name), r"(?m)^\s+[a-z-]+: write\s*$", f"{name} holds a write permission")


class ChecksWorkflowHoldsNoSecret(unittest.TestCase):
    def test_checks_yml_names_no_secret(self):
        self.assertNotRegex(text("checks.yml"), r"secrets\.(?!GITHUB_TOKEN)")


class ReleasePublishJob(unittest.TestCase):
    def test_publish_runs_although_confirm_was_skipped(self):
        t = text("release.yml")
        job = t[t.index("\n  publish:"):]
        condition = re.search(r"(?m)^    if:.*$", job).group()
        self.assertIn("!cancelled()", condition)


if __name__ == "__main__":
    unittest.main()
