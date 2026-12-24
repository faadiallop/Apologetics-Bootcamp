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


class OwnAnswerMomentsByHand(unittest.TestCase):
    """The six written moments for the coach's own answers (blueprint #511, C21) can be started by hand, alone."""

    def jobs(self):
        t = text("site-round.yml")
        body = t[t.index("\njobs:\n") + 6:]
        parts = re.split(r"(?m)^  ([a-z-]+):\n", body)
        return dict(zip(parts[1::2], parts[2::2]))

    def test_the_box_is_off_by_default_and_only_by_hand(self):
        t = text("site-round.yml")
        by_hand, called = t[:t.index("  workflow_call:")], t[t.index("  workflow_call:"):t.index("\npermissions:")]
        self.assertRegex(by_hand[by_hand.index("      moments:"):], r"type: boolean\s+default: false")
        self.assertNotIn("moments:", called)

    def test_it_starts_the_moments_and_nothing_else(self):
        jobs = self.jobs()
        self.assertIn("if: ${{ inputs.moments }}", jobs["moments"])
        self.assertIn("!inputs.moments", re.search(r"(?m)^    if:.*$", jobs["decide"]).group())
        for name in ("point-check", "replay"):
            self.assertIn("!inputs.moments", re.search(r"(?m)^    if:.*$", jobs[name]).group())

    def test_the_reader_gets_theology_at_the_pinned_commit(self):
        job = self.jobs()["moments"]
        self.assertIn("jq -r .rules measure/pins.json", job)
        self.assertIn("references/theology.md", job)
        self.assertIn("THEOLOGY_FILE:", job)
        self.assertIn('REPLAY_MOMENTS: "1"', job)
        self.assertIn("environment: measure", job)


class PracticeRoundsAtRelease(unittest.TestCase):
    """Every release runs a practice round for each group, and a failed one stops it (the owner, Dec 21, 2026)."""

    def job(self):
        t = text("site-round.yml")
        start = t.index("\n  practice:\n")
        end = t.index("\n  testers:\n", start)
        return t[start:end]

    def test_a_release_asks_for_them(self):
        t = text("site-round.yml")
        call = t[t.index("  workflow_call:"):t.index("\npermissions:")]
        practice = call[call.index("      practice:"):]
        self.assertRegex(practice, r"type: boolean\s+default: true")
        self.assertNotIn("practice:", text("release.yml").split("uses: ./.github/workflows/site-round.yml")[1].split("secrets:")[0])

    def test_they_run_every_group_from_the_practice_sample(self):
        job = self.job()
        self.assertIn('node rounds/practice-sample.mjs "$PRACTICE"', job)
        self.assertIn("--round rounds/practice-sample.md", job)

    def test_a_failed_round_fails_the_job(self):
        job = self.job()
        self.assertNotIn("continue-on-error", job)
        self.assertIn('exit "$failed"', job)

    def test_their_reports_reach_the_log(self):
        """The run's page and its files can't be read everywhere the results are needed; the log can."""
        job = self.job()
        self.assertIn('tee -a "$GITHUB_STEP_SUMMARY" < "../practice-rounds/$group.md"', job)
        self.assertIn("cat ../practice-rounds/summary.md", job)

    def test_the_release_record_names_them(self):
        self.assertIn("practice-rounds/summary.md", text("release.yml"))


if __name__ == "__main__":
    unittest.main()
