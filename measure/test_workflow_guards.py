"""Constraints the workflows' comments once stated, held as checks. Run: python3 -m unittest discover -s measure -p 'test_*.py'"""
import os
import re
import unittest

import test_measure_engine as engine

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


class LocalRequestCheck(unittest.TestCase):

    def job(self):
        t = text("checks.yml")
        start = t.index("\n  site-checks:")
        return t[start:t.index("\n  listening:", start)]

    def step(self):
        job = re.sub(r"(?m)^\s*#.*\n", "", self.job())
        steps = [s for s in re.split(r"(?m)^      - ", job) if "test/pinned-claude.test.ts" in s]
        self.assertEqual(len(steps), 1, "C14: one step of the site checks runs the check")
        return steps[0]

    def test_C14_it_runs_on_every_pull_request(self):
        self.assertRegex(text("checks.yml"), r"(?m)^  pull_request:\s*$")
        self.assertNotRegex(self.job(), r"(?m)^    if:")

    def test_C14_the_step_installs_the_pinned_claude_code_and_requires_it(self):
        step = self.step()
        self.assertIn('@anthropic-ai/claude-code@$(jq -r .claude_code ../measure/pins.json)', step)
        self.assertIn('PINNED_CLAUDE_REQUIRED: "1"', step)
        self.assertIn("PINNED_CLAUDE_BIN", step)
        self.assertNotRegex(step, r"(?m)^\s+(if|continue-on-error):")

    def test_C14_the_job_holds_no_sign_in(self):
        self.assertNotRegex(self.job(), r"secrets\.|ANTHROPIC_[A-Z_]+|OAUTH")


class TheSitesCoachByHand(unittest.TestCase):

    def calls(self, coaches):
        inputs = {"cap": "5", "coaches": coaches, "tests": "pauses-on-a-drilled-miss", "engine": ""}
        calls = engine.run_step("full", "Full run", "workflow_dispatch", inputs)
        return [c for c in calls if c[0] == "python3"]

    def steps(self):
        job = text("measure.yml")
        job = job[job.index("\n  full:\n"):job.index("\n  join:\n")]
        return re.split(r"(?m)^      - ", re.sub(r"(?m)^\s*#.*\n", "", job))

    def test_C20_the_names_are_asked_by_the_command_for_the_sites_coach(self):
        for coaches in ("site", "site:haiku:low:no-thinking:helps", "site,site"):
            (_, args, api_key, token), = self.calls(coaches)
            self.assertIn(f"measure/ask_tests.py run", args)
            self.assertIn(f"--coaches {coaches}", args)
            self.assertEqual((api_key, token), ("", "plan-token"))

    def test_C20_the_sites_packages_and_the_rules_index_are_installed_in_steps_of_their_own(self):
        steps = self.steps()
        ask = next(i for i, s in enumerate(steps) if s.startswith("name: Full run"))
        for needed in ("actions/setup-node@", "npm ci ", "node scripts/fetch-rules.mjs"):
            found = [i for i, s in enumerate(steps) if needed in s]
            self.assertEqual(len(found), 1, needed)
            self.assertLess(found[0], ask, needed)
            self.assertRegex(steps[found[0]], r"(?m)^\s*if: .*contains\(inputs\.coaches, 'site'\)", needed)
        for needed in ("npm ci ", "node scripts/fetch-rules.mjs"):
            step = next(s for s in steps if needed in s)
            self.assertIn("working-directory: site\n", step)


class PaidRunsByHandNameTheirProof(unittest.TestCase):
    """Every job a hand can start that holds a model's key waits on foundations' proof gate. The testers'
    judge proves no change (it reads sessions already paid for, and ends where there are none). The site
    round is left out for now: its form holds ten boxes, the most main's workflow checker allows, and it
    is mostly the cheap check itself."""
    EXEMPT = {"judge.yml", "site-round.yml"}

    def jobs(self, name):
        body = text(name)[text(name).index("\njobs:\n") + 6:]
        parts = re.split(r"(?m)^  ([\w-]+):\n", body)
        return dict(zip(parts[1::2], parts[2::2]))

    def waits_on_proof(self, jobs, job):
        line = re.search(r"(?m)^    needs: \[?([\w, -]+)\]?$", jobs[job])
        needs = [n.strip() for n in line[1].split(",")] if line else []
        return "proof" in needs or any(self.waits_on_proof(jobs, n) for n in needs)

    def test_each_waits_on_the_gate(self):
        paid = {}
        for name in sorted(os.listdir(WORKFLOWS)):
            if name in self.EXEMPT or not re.search(r"(?m)^  workflow_dispatch:", text(name)):
                continue
            jobs = self.jobs(name)
            keyed = [j for j, body in jobs.items() if re.search(r"secrets\.(CLAUDE_CODE_OAUTH_TOKEN|ANTHROPIC_API_KEY)", body)
                     and "uses: faadiallop/foundations/.github/workflows/mason" not in body]
            if not keyed:
                continue
            paid[name] = keyed
            with self.subTest(name):
                self.assertIn("uses: faadiallop/foundations/.github/workflows/proof-gate.yml@main", jobs.get("proof", ""))
                for job in keyed:
                    self.assertTrue(self.waits_on_proof(jobs, job), f"{name}: {job} can run with no proof named")
                    condition = re.search(r"(?m)^    if:.*$", jobs[job])
                    if condition and re.search(r"cancelled\(\)|always\(\)", condition[0]):
                        self.assertIn("needs.proof.result == 'success'", condition[0],
                                      f"{name}: {job} runs on past a refused proof")
        self.assertEqual(set(paid), {"measure.yml", "release.yml"})

    def test_a_job_skipped_above_the_release_does_not_skip_its_tests(self):
        jobs = self.jobs("measure.yml")
        for job in ("full", "confirm"):
            condition = re.search(r"(?m)^    if:.*$", jobs[job])[0]
            self.assertIn("!cancelled() && needs.proof.result == 'success' &&", condition, job)

    def test_a_proof_link_to_no_run_is_refused_and_files_no_issue(self):
        line = next(l for l in text("release.yml").splitlines() if "actions/runs/$run" in l and "gh api" in l)
        self.assertIn("|| echo '{}' > proof-run.json", line)

    def test_the_release_looks_at_nothing_before_the_gate(self):
        self.assertTrue(self.waits_on_proof(self.jobs("release.yml"), "look"))


class ReleasePublishJob(unittest.TestCase):
    def test_publish_runs_although_confirm_was_skipped(self):
        t = text("release.yml")
        job = t[t.index("\n  publish:"):]
        condition = re.search(r"(?m)^    if:.*$", job).group()
        self.assertIn("!cancelled()", condition)


class OwnAnswerMomentsByHand(unittest.TestCase):
    """The seven written moments for the coach's own answers (blueprint #511, C21) can be started by hand, alone."""

    def jobs(self):
        t = text("site-round.yml")
        body = t[t.index("\njobs:\n") + 6:]
        parts = re.split(r"(?m)^  ([a-z-]+):\n", body)
        return dict(zip(parts[1::2], parts[2::2]))

    def condition(self, job):
        return re.search(r"(?m)^    if:.*$", self.jobs()[job]).group().strip()

    def test_the_word_moments_in_the_replay_box_starts_them_and_nothing_else(self):
        t = text("site-round.yml")
        self.assertRegex(t[t.index("      replay:\n"):], r'type: string\s+default: ""')
        self.assertNotIn("replay:", t[t.index("  workflow_call:"):t.index("\npermissions:")])
        self.assertEqual(self.condition("moments"), "if: ${{ inputs.replay == 'moments' }}")
        self.assertEqual(self.condition("replay"), "if: ${{ inputs.replay && inputs.replay != 'moments' && inputs.replay != 'fit' && inputs.replay != 'point-check' && !startsWith(inputs.replay, 'members') }}")
        self.assertEqual(self.condition("point-check"), "if: ${{ inputs.replay == 'point-check' || inputs.replay == 'fit' }}")
        self.assertEqual(self.condition("decide"), "if: ${{ !inputs.replay }}")

    def test_the_moments_run_signed_in_and_a_miss_fails_the_job(self):
        job = self.jobs()["moments"]
        self.assertIn("    environment: measure\n", job)
        self.assertIn("CLAUDE_CODE_OAUTH_TOKEN: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}\n", job)
        self.assertIn('REPLAY_MOMENTS: "1"\n', job)
        self.assertRegex(job, r"(?m)^          npx vitest run test/practice-ending-live\.test\.mjs$")
        self.assertNotIn("continue-on-error", job)

    def test_every_job_that_runs_the_sites_live_tests_fetches_the_rules_first(self):
        # Run 51504474911: the fit check's cases stopped before asking anything, for want of the fetched rules.
        live = {name: job for name, job in self.jobs().items() if "npx vitest run" in job}
        self.assertEqual(set(live), {"point-check", "replay", "moments", "members"})
        for name, job in live.items():
            self.assertIn("          node scripts/fetch-rules.mjs\n", job, name)
            self.assertLess(job.index("node scripts/fetch-rules.mjs"), job.index("npx vitest run"), name)

    def test_the_member_trial_starts_by_its_word_alone_and_under_its_caps(self):
        # The owner, Dec 24, 2026: "Yes" to the trial for up to $4, its first try and its whole together.
        self.assertEqual(self.condition("members"), "if: ${{ startsWith(inputs.replay, 'members') }}")
        job = self.jobs()["members"]
        self.assertIn("    environment: measure\n", job)
        caps = [float(c) for c in re.search(r"MEMBER_TRIAL_CAP_USD: .*'([\d.]+)' \|\| '([\d.]+)'", job).groups()]
        self.assertLessEqual(sum(caps), 4)
        self.assertNotIn("continue-on-error", job)

    def test_the_reader_gets_theology_at_the_pinned_commit(self):
        job = self.jobs()["moments"]
        self.assertIn('at="$(jq -r .rules measure/pins.json)"\n', job)
        self.assertIn("faadiallop/foundations/$at/plugins/domain-principles/skills/domain-principles/references/theology.md", job)
        self.assertIn("THEOLOGY_FILE: ${{ runner.temp }}/theology.md\n", job)


class TheCoachNamedByHand(unittest.TestCase):

    def inputs(self, trigger, end):
        t = text("site-round.yml")
        form = t[t.index(f"  {trigger}:\n"):t.index(end)]
        return re.findall(r"(?m)^      ([a-z_]+):$", form)

    def test_c4_the_form_has_ten_boxes_and_one_is_the_coachs_name(self):
        # A release checks this file with main's older workflow checker, which allows ten.
        boxes = self.inputs("workflow_dispatch", "  workflow_call:\n")
        self.assertEqual(len(boxes), 10)
        self.assertIn("coach", boxes)
        self.assertNotIn("point_check", boxes)
        self.assertNotIn("coach", self.inputs("workflow_call", "\npermissions:"))

    def test_c4_the_point_check_is_a_word_of_the_replay_box(self):
        t = text("site-round.yml")
        self.assertIn("POINT_CHECK: ${{ inputs.replay == 'point-check' }}\n", t)
        self.assertNotIn("inputs.point_check", t)

    def test_c4_every_round_is_given_the_name(self):
        t = text("site-round.yml")
        for job, end in (("round", "practice"), ("practice", "practice-results"), ("testers", "tester-results")):
            body = t[t.index(f"\n  {job}:\n"):t.index(f"\n  {end}:\n")]
            self.assertIn("          COACH: ${{ inputs.coach }}\n", body, job)
            self.assertRegex(body, r'node rounds/run\.mjs [^\n]*\$\{COACH:\+--coach "\$COACH"\}', job)

    def test_c4_every_replay_is_given_the_name(self):
        t = text("site-round.yml")
        for job, end in (("replay", "moments"), ("moments", "members"), ("members", "testers")):
            body = t[t.index(f"\n  {job}:\n"):t.index(f"\n  {end}:\n")]
            self.assertIn("          REPLAY_COACH: ${{ inputs.coach }}\n", body, job)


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

    def test_they_can_run_without_a_training_round_beside_them(self):
        t = text("site-round.yml")
        self.assertIn("\n    needs: decide\n    if: ${{ needs.decide.outputs.run == 'true' && inputs.round != 'none' }}\n", t[t.index("\n  round:\n"):t.index("\n  practice:\n")])
        self.assertNotIn("inputs.round", self.job())
        # A release passes no round, so its training round runs as before.
        self.assertNotIn("      round:", t[t.index("  workflow_call:"):t.index("\npermissions:")])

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
