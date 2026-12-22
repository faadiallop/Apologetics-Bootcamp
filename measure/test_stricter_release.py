"""Tests of the stricter release (the owner, Dec 21, 2026): every statement that fails is run once more,
on Sonnet, and stops the release if it fails again, unless it waits on a fix whose issue is still open; a
release after a failed one reuses what nothing changed under; the tools are pinned.
Run: python3 -m unittest discover -s measure -p 'test_*.py'"""
import json
import os
import re
import sys
import tempfile
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import coverage  # noqa: E402
import release  # noqa: E402
import run_tests  # noqa: E402

A, B, C, D = "a" * 40, "b" * 40, "c" * 40, "d" * 40


def results(verdicts, errors=()):
    rows = [{"test": t, "coach": "sonnet", "cost": 1.0,
             "verdicts": {s: {"passes": v == "pass", "reason": ""} for s, v in stmts.items()}}
            for t, stmts in verdicts.items()]
    rows += [{"test": t, "coach": "sonnet", "cost": 0.0, "verdicts": {}, "error": "no result"} for t in errors]
    return {"results": rows, "verdicts": verdicts}


def workflow(name):
    with open(os.path.join(ROOT, ".github", "workflows", name), encoding="utf-8") as f:
        return f.read()


def job(text, name):
    """One job of a workflow, from its name to the next job's."""
    start = text.index(f"\n  {name}:\n")
    nxt = re.search(r"\n  [a-z-]+:\n", text[start + 1:])
    return text[start:start + 1 + nxt.start()] if nxt else text[start:]


class EveryFailureIsRunAgain(unittest.TestCase):
    def test_any_failing_statement_is_run_again_whether_new_or_old(self):
        now = results({"t": {"01": "fail", "02": "pass"}, "u": {"01": "fail"}})
        retry, waited = release.retry_list(now, {}, set())
        self.assertEqual(retry, [("t", "01"), ("u", "01")])
        self.assertEqual(waited, [])

    def test_a_statement_that_fails_again_stops_the_release(self):
        now = results({"t": {"01": "fail"}})
        again = results({"t": {"01": "fail"}})
        reasons, _ = release.gate(now, "success", again)
        self.assertEqual(len(reasons), 1)
        self.assertIn("`t/01`", reasons[0])

    def test_a_statement_that_passes_when_run_again_does_not_stop_it(self):
        now = results({"t": {"01": "fail", "02": "pass"}})
        again = results({"t": {"01": "pass", "02": "pass"}})
        reasons, notes = release.gate(now, "success", again)
        self.assertEqual(reasons, [])
        self.assertIn("`t/01`", notes[0])

    def test_with_no_run_again_a_failing_statement_stops_it(self):
        reasons, _ = release.gate(results({"t": {"01": "fail"}}), "success", None)
        self.assertIn("`t/01`", reasons[0])

    def test_a_run_again_that_did_not_finish_clears_nothing(self):
        now = results({"t": {"01": "fail"}})
        unfinished = results({"t": {"01": "pass"}}, errors=["t"])
        self.assertIn("`t/01`", release.gate(now, "success", unfinished)[0][0])

    def test_a_clean_measure_and_round_goes(self):
        self.assertEqual(release.gate(results({"t": {"01": "pass"}}), "success"), ([], []))

    def test_the_site_round_and_an_unfinished_measure_still_stop_it(self):
        self.assertIn("site round", release.gate(results({}), "failure")[0][0])
        self.assertTrue(release.gate(None, "success")[0])
        self.assertIn("did not finish", release.gate(results({}, errors=["t"]), "success")[0][0])


class WaitingOnAFix(unittest.TestCase):
    WAITING = {("t", "01"): 412}

    def test_a_statement_waiting_on_an_open_issue_is_a_note(self):
        now = results({"t": {"01": "fail"}})
        retry, waited = release.retry_list(now, self.WAITING, {412})
        self.assertEqual(retry, [])
        self.assertEqual(waited, [("t", "01", 412)])
        reasons, notes = release.gate(now, "success", None, self.WAITING, {412})
        self.assertEqual(reasons, [])
        self.assertTrue(any("`t/01`" in n and "#412" in n for n in notes))

    def test_once_its_issue_is_closed_the_mark_no_longer_counts(self):
        now = results({"t": {"01": "fail"}})
        retry, waited = release.retry_list(now, self.WAITING, set())
        self.assertEqual(retry, [("t", "01")])
        self.assertEqual(waited, [])
        self.assertIn("`t/01`", release.gate(now, "success", None, self.WAITING, set())[0][0])

    def test_a_waiting_statement_that_passes_is_named_so_its_mark_can_come_off(self):
        _, notes = release.gate(results({"t": {"01": "pass"}}), "success", None, self.WAITING, {412})
        self.assertTrue(any("`t/01`" in n and "mark" in n for n in notes))

    def test_the_marks_are_read_from_the_commit(self):
        with mock.patch.object(release, "git", return_value='{"t/01-a-statement": 412}'):
            self.assertEqual(release.waiting_at(A), {("t", "01-a-statement"): 412})
        with mock.patch.object(release, "git", side_effect=release.subprocess.CalledProcessError(128, "git")):
            self.assertEqual(release.waiting_at(A), {})

    def test_the_repo_holds_a_marks_file_naming_real_statements(self):
        with open(os.path.join(ROOT, release.WAITING), encoding="utf-8") as f:
            marks = json.load(f)
        for key, issue in marks.items():
            test, statement = key.split("/", 1)
            self.assertIn(statement, run_tests.statements(test, "HEAD"), key)
            self.assertIsInstance(issue, int)


class RetryCap(unittest.TestCase):
    def test_the_cap_grows_with_the_tests_to_run_again(self):
        self.assertEqual(release.retry_cap(0), 30)
        self.assertEqual(release.retry_cap(7), 30)
        self.assertEqual(release.retry_cap(15), 45)

    def test_compare_writes_the_cap_and_the_release_passes_it_on(self):
        t = workflow("release.yml")
        self.assertIn("--cap-out", t)
        self.assertIn("cap: ${{ needs.compare.outputs.cap }}", t)
        self.assertNotIn('cap: "30"', t)


class RunAgainOnSonnetOnce(unittest.TestCase):
    def test_the_screen_runs_each_test_once_on_sonnet_and_never_on_opus(self):
        plans = []

        def fake(root, plan, cap, label):
            plans.append(list(plan))
            return [{"test": t, "coach": m, "cost": 1.0, "verdicts": {"01": {"passes": False, "reason": ""}}}
                    for t, m in plan]

        with tempfile.TemporaryDirectory() as d:
            base = os.path.join(d, "base.json")
            with open(base, "w", encoding="utf-8") as f:
                json.dump({"verdicts": {"t": {"01": "pass"}, "u": {"01": "pass"}}}, f)
            argv = ["run_tests.py", "screen", "--engine", "claude-code", "--rev", "HEAD", "--tests", "t,u",
                    "--baseline", base, "--out", os.path.join(d, "out.json"), "--cap", "30"]
            with mock.patch.object(sys, "argv", argv), mock.patch.object(run_tests, "run_claude_code", fake), \
                    mock.patch.object(run_tests.coverage, "rules", return_value=("r" * 40, d)), \
                    mock.patch("builtins.print"):
                run_tests.main()
        self.assertEqual(plans, [[("t", "sonnet"), ("u", "sonnet")]])

    def test_claude_code_is_given_the_full_model_ids(self):
        calls = []
        with mock.patch.object(run_tests, "plugin_with_rules", lambda root, dest: dest), \
                mock.patch.object(run_tests.subprocess, "run", lambda cmd, **kw: calls.append(cmd)), \
                mock.patch("builtins.print"):
            run_tests.run_claude_code(".", [("t", "sonnet")], 10.0, "test")
        cmd = calls[0]
        self.assertEqual(cmd[cmd.index("--model") + 1], run_tests.MODELS["sonnet"])
        self.assertEqual(cmd[cmd.index("--judge-model") + 1], run_tests.MODELS["sonnet"])


class TestersEveryOtherRelease(unittest.TestCase):
    def rec(self, testers):
        body = "## The measure\n\nEvery test, once.\n\n" + release.MARK.format(sha=A, base=B)
        return {"number": 1, "sha": A, "body": body + ("\n\n## Tester rounds\n\n- one" if testers else ""), "out": ""}

    def test_they_run_when_the_last_release_did_not_run_them(self):
        self.assertTrue(release.testers_due([self.rec(False)]))
        self.assertFalse(release.testers_due([self.rec(True)]))
        self.assertTrue(release.testers_due([]))

    def test_the_release_asks_for_them_only_when_due(self):
        t = workflow("release.yml")
        call = t.split("uses: ./.github/workflows/site-round.yml")[1].split("secrets:")[0]
        self.assertIn("testers: ${{ needs.look.outputs.testers == 'true' }}", call)
        self.assertIn("release.py testers", t)


class ReuseAfterAFailedRelease(unittest.TestCase):
    OLD = results({"t": {"01": "pass"}, "u": {"01": "fail"}, "v": {"01": "pass"}}, errors=["w"])

    def test_after_a_fix_outside_what_the_tests_read_only_the_failed_tests_run_again(self):
        kept, run = release.reuse_plan(self.OLD, ["site/src/practice.ts"], ["t", "u", "v", "w", "x"])
        self.assertEqual(sorted(r["test"] for r in kept), ["t", "v"])
        self.assertEqual(run, ["u", "w", "x"])

    def test_a_test_whose_own_folder_changed_runs_again(self):
        kept, run = release.reuse_plan(self.OLD, [f"{coverage.EVALS}/t/prompt.md"], ["t", "u", "v", "w"])
        self.assertEqual([r["test"] for r in kept], ["v"])
        self.assertEqual(run, ["t", "u", "w"])

    def test_a_change_to_the_skill_the_runner_or_the_pins_runs_everything(self):
        for path in ("skills/apologetics-boot-camp/SKILL.md", "skills/apologetics-boot-camp/sops/10-islam.md",
                     "measure/run_tests.py", "measure/coverage.py", release.PINS, "measure/every-turn/x.md",
                     ".claude-plugin/plugin.json"):
            kept, run = release.reuse_plan(self.OLD, [path], ["t", "u", "v", "w"])
            self.assertEqual((kept, run), ([], ["t", "u", "v", "w"]), path)

    def test_the_sources_are_the_closed_failures_at_the_gate_since_the_last_release_newest_first(self):
        run_url = "https://github.com/o/r/actions/runs/{}"
        issues = [
            {"number": 9, "state": "closed", "body": f"x\n\nThe run: {run_url.format(90)}\n\n<!-- release-failure gate {C} -->"},
            {"number": 8, "state": "closed", "body": f"x\n\nThe run: {run_url.format(80)}\n\n<!-- release-failure checks {D} -->"},
            {"number": 7, "state": "closed", "body": f"x\n\nThe run: {run_url.format(70)}\n\n<!-- release-failure gate {B} -->"},
        ]
        ancestor = lambda a, b: (a, b) in {(C, "next"), (B, "next"), (B, "main")}  # noqa: E731
        # B is behind main: it went out since, so its run is no source.
        self.assertEqual(release.reuse_sources(issues, "main", "next", ancestor), [("90", C)])
        self.assertEqual(release.reuse_sources(issues[2:], "main", "next", ancestor), [])
        # Not yet on main, it is one too, after the newer (the owner, Dec 22, 2026: every pass is kept).
        on_next = lambda a, b: b == "next"  # noqa: E731
        self.assertEqual(release.reuse_sources(issues, "main", "next", on_next), [("90", C), ("70", B)])

    def test_a_pass_two_releases_back_still_goes_by_the_groups_its_test_reads(self):
        old, newer = results({"t": {"01": "pass"}, "u": {"01": "pass"}}), results({"v": {"01": "pass"}})
        changed = {A: ["skills/apologetics-boot-camp/sops/islam/10-islam.md"], B: []}
        groups = {"t": ["islam"], "u": ["atheism"], "v": ["islam"]}
        kept, run = release.keep_passes([(B, newer), (A, old)], changed.get, ["t", "u", "v"], groups)
        self.assertEqual({sha: [r["test"] for r in rows] for sha, rows in kept.items()}, {A: ["u"], B: ["v"]})
        self.assertEqual(run, ["t"])

    def test_merge_keeps_the_reused_rows_and_names_where_they_came_from(self):
        kept = [r for r in self.OLD["results"] if r["test"] == "t"]
        new = results({"u": {"01": "pass"}})
        merged = release.merge(new, kept, ["u"], C)
        self.assertEqual(sorted(merged["verdicts"]), ["t", "u"])
        self.assertEqual(merged["reused"], {"from": C, "tests": ["t"]})
        self.assertEqual(merged["cost"], 1.0)

    def test_merge_gives_nothing_when_tests_were_due_and_no_run_came(self):
        self.assertIsNone(release.merge(None, [], ["u"], C))
        only_kept = release.merge(None, [self.OLD["results"][0]], [], C)
        self.assertEqual(list(only_kept["verdicts"]), ["t"])

    def test_the_release_record_says_which_results_were_reused(self):
        merged = release.merge(results({"u": {"01": "pass"}}), [self.OLD["results"][0]], ["u"], C)
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "r.json")
            with open(path, "w", encoding="utf-8") as f:
                json.dump(merged, f)
            text = "\n".join(release.measure_lines(path))
        self.assertIn(C[:8], text)
        self.assertIn("`t`", text)

    def test_the_release_measures_only_what_it_must_and_judges_the_merged_results(self):
        t = workflow("release.yml")
        self.assertIn("release.py reuse-source", t)
        self.assertIn("release.py reuse-plan", t)
        self.assertIn("release.py merge", t)
        self.assertIn("tests: ${{ needs.prior.outputs.tests }}", t)
        for name in ("compare", "gate"):
            self.assertIn("name: measure-merged", job(t, name), name)
            self.assertNotIn("name: measure-results", job(t, name), name)
        self.assertRegex(t, r"(?m)^  actions: read\b")
        m = workflow("measure.yml")
        call = m[m.index("  workflow_call:"):m.index("\npermissions:")]
        self.assertIn("      tests:", call)


class Pins(unittest.TestCase):
    def pins(self):
        with open(os.path.join(ROOT, release.PINS), encoding="utf-8") as f:
            return json.load(f)

    def test_the_pins_name_exact_versions(self):
        p = self.pins()
        self.assertRegex(p["claude_code"], r"^\d+\.\d+\.\d+$")
        self.assertRegex(p["rules"], r"^[0-9a-f]{40}$")

    def test_every_workflow_installs_the_pinned_claude_code(self):
        for name in ("measure.yml", "site-round.yml"):
            t = workflow(name)
            installs = [l for l in t.splitlines() if "npm install -g" in l]
            self.assertTrue(installs, name)
            for line in installs:
                self.assertIn('"@anthropic-ai/claude-code@$(jq -r .claude_code measure/pins.json)"', line, name)

    def test_the_tests_fetch_the_rules_at_the_pinned_commit(self):
        cmds = []

        class Done:
            stdout = self.pins()["rules"] + "\n"

        def fake(cmd, **kw):
            cmds.append(cmd)
            return Done()

        coverage.rules.cache_clear()
        self.addCleanup(coverage.rules.cache_clear)
        with mock.patch.object(coverage.subprocess, "run", fake):
            commit, _ = coverage.rules()
        self.assertEqual(commit, self.pins()["rules"])
        self.assertTrue(any(self.pins()["rules"] in c for c in cmds), cmds)
        self.assertFalse(any("clone" in c for c in cmds), "a clone takes main, not the pin")

    def test_a_moved_pin_deploys_the_site_so_it_bundles_the_rules_it_names(self):
        with mock.patch.object(release, "changed", return_value=[release.PINS]):
            self.assertEqual(release.site(A, B), "deploy")

    def test_the_site_fetches_the_rules_at_the_pinned_commit(self):
        with open(os.path.join(ROOT, "site", "scripts", "fetch-rules.mjs"), encoding="utf-8") as f:
            script = f.read()
        self.assertIn("measure/pins.json", script)
        self.assertNotIn("/foundations/main/", script)


class RoundsRunOnceMore(unittest.TestCase):
    def test_a_failed_training_round_runs_once_more(self):
        body = job(workflow("site-round.yml"), "round")
        self.assertEqual(len(re.findall(r"node rounds/run\.mjs", body)), 1, "one call, made at most twice")
        self.assertEqual(body.count("if train; then status=0"), 2, "a first try and one more")

    def test_a_failed_practice_round_runs_once_more_on_the_topic_it_had(self):
        body = job(workflow("site-round.yml"), "practice")
        self.assertIn("practice-sample.mjs --retry", body)
        self.assertIn("PRACTICE_SEED:", body)


if __name__ == "__main__":
    unittest.main()
