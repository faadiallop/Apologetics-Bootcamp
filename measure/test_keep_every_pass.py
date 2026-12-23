"""Tests of what one release leaves to the next (the owner, Dec 22, 2026): every test that passed keeps its pass
through any number of releases, stopped or gone out, until something it reads changes; and the site and practice
rounds, which cost little, come before the measure, which costs much, so a failed round stops the release
before the measure is paid for.
Run: python3 -m unittest discover -s measure -p 'test_*.py'"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import coverage  # noqa: E402
import release  # noqa: E402

A, B, C, D = "a" * 40, "b" * 40, "c" * 40, "d" * 40
SKILL = "skills/apologetics-boot-camp/SKILL.md"


def ran(**tests):
    """A run's results, in which each test passed (True) or failed (False)."""
    return {"results": [{"test": t, "coach": "sonnet", "cost": 1.0, "verdicts": {"01": {"passes": ok, "reason": ""}}}
                        for t, ok in tests.items()]}


def workflow(name="release.yml"):
    with open(os.path.join(ROOT, ".github", "workflows", name), encoding="utf-8") as f:
        return f.read()


def job(name):
    text = workflow()
    start = text.index(f"\n  {name}:\n")
    nxt = re.search(r"\n  [a-z-]+:\n", text[start + 1:])
    return text[start:start + 1 + nxt.start()] if nxt else text[start:]


def needs(name):
    return re.search(r"(?m)^    needs: \[?([^\]\n]*)", job(name)).group(1).split(", ")


def runs_when(name, cancelled=False, prepare="true", tests="all", **results):
    """Whether a job's `if` lets it run, given its needs' results (success, unless named here)."""
    e = re.search(r"(?m)^    if: \$\{\{ (.*) \}\}$", job(name)).group(1)
    e = e.replace("!cancelled()", str(not cancelled))
    e = e.replace("needs.look.outputs.prepare", repr(prepare)).replace("needs.prior.outputs.tests", repr(tests))
    e = re.sub(r"needs\.([\w-]+)\.result", lambda m: repr(results.get(m.group(1).replace("-", "_"), "success")), e)
    return eval(e.replace("&&", " and ").replace("||", " or "), {"__builtins__": {}})  # noqa: S307 (our own file)


def a_run(path="release.yml", branch="main", event="workflow_dispatch"):
    return {"path": f".github/workflows/{path}", "head_branch": branch, "event": event}


AFTER_A_MERGE = a_run("coaching-tests.yml", "next", "push")


class WhichRunsLend(unittest.TestCase):
    def test_a_release_and_the_tests_after_a_merge_into_next_lend_and_nothing_else_does(self):
        # Whether each went out or was stopped does not matter: a pass is judged by its files alone.
        for run in (a_run(), a_run(event="schedule"), AFTER_A_MERGE):
            self.assertTrue(release.lends(run), run)
        for run in (a_run(branch="next"), a_run(branch="claude/x"), a_run("measure.yml", "next"), a_run("measure.yml"),
                    a_run("coaching-tests.yml", "next"), a_run("coaching-tests.yml", "next", "pull_request"),
                    a_run("coaching-tests.yml", "claude/x", "push"), a_run("coaching-tests.yml", "main", "push")):
            self.assertFalse(release.lends(run), run)


class KeepEveryPass(unittest.TestCase):
    def keep(self, sources, tests, **changed):
        """({test: commit its pass is from}, tests to run), given the files changed since each source's commit."""
        kept, run = release.keep_passes(sources, lambda sha: changed.get(sha[0], []), list(tests))
        return {r["test"]: sha for sha, rows in kept.items() for r in rows}, run

    def test_a_short_run_after_a_long_one_forgets_none_of_its_passes(self):
        # Dec 22, 2026: the release of f18ee032 ran every test and four failed; the release of ffe2518d ran those
        # four and two failed at first. The next one must run those two, not the 41 that passed before.
        first = ran(t=True, u=True, v=False, w=False)
        second = ran(v=True, w=False)
        self.assertEqual(self.keep([(B, second), (A, first)], "tuvw"), ({"t": A, "u": A, "v": B}, ["w"]))

    def test_the_newest_result_of_a_test_decides(self):
        self.assertEqual(self.keep([(B, ran(t=False)), (A, ran(t=True))], "t"), ({}, ["t"]))

    def test_a_pass_is_checked_against_everything_changed_since_its_own_run(self):
        own = f"{coverage.EVALS}/t/prompt.md"
        kept, run = self.keep([(B, ran(v=True)), (A, ran(t=True, u=True))], "tuv", a=[own, "site/x.ts"], b=["site/x.ts"])
        self.assertEqual((kept, run), ({"u": A, "v": B}, ["t"]))

    def test_a_change_to_the_skill_drops_the_passes_before_it_and_keeps_those_after(self):
        kept, run = self.keep([(B, ran(t=True)), (A, ran(t=True, u=True))], "tu", a=[SKILL])
        self.assertEqual((kept, run), ({"t": B}, ["u"]))
        kept, run = self.keep([(B, ran(t=True)), (A, ran(u=True))], "tu", a=[SKILL], b=[SKILL])
        self.assertEqual((kept, run), ({}, ["t", "u"]))

    def test_a_run_that_did_not_finish_or_a_new_test_runs(self):
        cut = {"results": [{"test": "t", "coach": "sonnet", "verdicts": {}, "error": "no result"}]}
        self.assertEqual(self.keep([(A, cut)], "tn"), ({}, ["t", "n"]))

    def test_two_runs_of_one_commit_both_lend(self):
        self.assertEqual(self.keep([(A, ran(u=True)), (A, ran(t=True, u=False))], "tu"), ({"t": A, "u": A}, []))

    def test_a_pass_with_another_coach_does_not_count(self):
        other = ran(t=True)
        other["results"][0]["coach"] = "opus"
        self.assertEqual(self.keep([(B, other), (A, ran(t=True))], "t"), ({}, ["t"]))

    def test_with_no_earlier_release_every_test_runs(self):
        self.assertEqual(self.keep([], "tu"), ({}, ["t", "u"]))

    def test_the_record_names_every_release_the_passes_came_from(self):
        kept = ran(t=True)["results"] + ran(u=True)["results"]
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "r.json")
            with open(path, "w", encoding="utf-8") as f:
                json.dump(release.merge(ran(v=True), kept, ["v"], f"{B},{A}"), f)
            text = "\n".join(release.measure_lines(path))
        self.assertIn(f"`{B[:8]}`, `{A[:8]}`", text)
        self.assertIn("2 of them reused", text)


class TheStepThatChooses(unittest.TestCase):
    """The release's own step, run on a small repo with a stand-in for gh."""

    GH = """#!/usr/bin/env python3
import os, sys, zipfile
path = sys.argv[-1]
if path.endswith("/zip"):
    stored = path.split("/")[-2]
    with zipfile.ZipFile(sys.stdout.buffer, "w") as z:
        z.write(f"{os.environ['STAND_IN']}/{stored}.json", "results.json")
else:
    what = "artifacts" if "/actions/artifacts?name=measure-results&" in path else "run-" + path.split("/actions/runs/")[1]
    with open(f"{os.environ['STAND_IN']}/asked", "a") as f:
        f.write(what + "\\n")
    print(open(f"{os.environ['STAND_IN']}/{what}.json").read())
"""

    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.dir = d.name
        self.stand_in, self.repo = os.path.join(d.name, "gh"), os.path.join(d.name, "repo")
        os.makedirs(self.stand_in)
        self.git("init", "-q", "-b", "main", self.repo, at=d.name)
        for t in "tuvw":
            self.write(f"{coverage.EVALS}/{t}/case.yaml", "x")
            self.write(f"{coverage.EVALS}/{t}/prompt.md", "x")
        # The scripts of the branch under test, as main holds them when a release runs.
        for name in os.listdir(HERE):
            if name.endswith(".py") and not name.startswith("test_"):
                with open(os.path.join(HERE, name), encoding="utf-8") as f:
                    self.write(f"measure/{name}", f.read())
        self.main = self.commit("base")
        self.git("remote", "add", "origin", self.repo)
        self.git("checkout", "-q", "-b", "next")
        gh = os.path.join(self.stand_in, "gh")
        with open(gh, "w", encoding="utf-8") as f:
            f.write(self.GH)
        os.chmod(gh, 0o755)

    def git(self, *args, at=None):
        return subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@example.com", *args],
                              cwd=at or self.repo, capture_output=True, encoding="utf-8", check=True).stdout.strip()

    def write(self, path, text):
        full = os.path.join(self.repo, path)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "w", encoding="utf-8") as f:
            f.write(text)

    def commit(self, text):
        self.write("site/x.ts", text)
        self.git("add", "-A")
        self.git("commit", "-q", "-m", text)
        return self.git("rev-parse", "HEAD")

    def go_out(self):
        """The release of next's commit goes out: main moves to it."""
        self.git("branch", "-f", "main", "next")

    def choose(self, releases, coaches="sonnet", expired=()):
        """(the step's outputs, the tests kept), after runs [(commit, results or None, the run if it is
        not a release)], in the order their results were written. A run's id says nothing of that order."""
        shutil.rmtree(os.path.join(self.repo, "old"), ignore_errors=True)  # each release has a fresh checkout
        artifacts = []
        for i, (sha, results, *other) in enumerate(releases, 9):
            run = {"id": 100 - i, **(other[0] if other else a_run())}
            with open(os.path.join(self.stand_in, f"run-{100 - i}.json"), "w", encoding="utf-8") as f:
                json.dump(run, f)
            if results is not None:
                artifacts.append({"id": i, "expired": i in expired, "created_at": f"2026-12-23T{i:02}:00:00Z",
                                  "workflow_run": {"id": 100 - i, "head_branch": run["head_branch"]}})
                if i not in expired:
                    with open(os.path.join(self.stand_in, f"{i}.json"), "w", encoding="utf-8") as f:
                        json.dump({"rev": sha, **results}, f)
        # As gh gives more than one page: one JSON object after another.
        with open(os.path.join(self.stand_in, "artifacts.json"), "w", encoding="utf-8") as f:
            for page in (artifacts[:1], artifacts[1:]):
                f.write(json.dumps({"artifacts": page}) + "\n")
        lines = job("prior").split("        run: |\n", 1)[1].splitlines()
        body = []
        for line in lines:
            if line.strip() and not line.startswith(" " * 10):
                break
            body.append(line[10:])
        out = os.path.join(self.dir, "output")
        open(out, "w").close()
        env = {**os.environ, "PATH": self.stand_in + os.pathsep + os.environ["PATH"], "STAND_IN": self.stand_in,
               "SHA": self.git("rev-parse", "HEAD"), "COACHES": coaches, "GITHUB_REPOSITORY": "o/r",
               "FAILED_LABEL": "release-failed", "GITHUB_OUTPUT": out,
               "GITHUB_STEP_SUMMARY": os.path.join(self.dir, "summary")}
        env.pop("GATE_REPO", None)
        # GitHub runs a step with bash -e; the scratch files go in the checkout, as there.
        done = subprocess.run(["bash", "-e", "-c", "\n".join(body)], cwd=self.repo, env=env, capture_output=True,
                              encoding="utf-8")
        self.assertEqual(done.returncode, 0, done.stderr)
        with open(out, encoding="utf-8") as f:
            outputs = dict(line.split("=", 1) for line in f.read().splitlines())
        with open(os.path.join(self.repo, "kept.json"), encoding="utf-8") as f:
            return outputs, sorted(r["test"] for r in json.load(f))

    def test_a_chain_of_stopped_releases_keeps_every_pass(self):
        one = self.commit("one")
        two = self.commit("two")
        three = self.commit("three")  # stopped by a practice round, so it ran no test and left no results
        self.commit("four")
        out, kept = self.choose([(one, ran(t=True, u=True, v=False, w=False)), (two, ran(v=True, w=False)), (three, None)])
        self.assertEqual((out["tests"], kept), ("w", ["t", "u", "v"]))
        self.assertEqual(out["from"], f"{two},{one}")

    def test_when_every_pass_is_kept_no_test_runs(self):
        one = self.commit("one")
        out, kept = self.choose([(one, ran(t=True, u=True, v=True, w=True))])
        self.assertEqual((out["tests"], kept), ("none", ["t", "u", "v", "w"]))

    def test_a_change_to_the_skill_runs_everything(self):
        one = self.commit("one")
        self.write(SKILL, "new words")
        self.commit("two")
        out, kept = self.choose([(one, ran(t=True, u=True, v=True, w=True))])
        self.assertEqual((out["tests"], kept, out["from"]), ("all", [], ""))

    def test_after_releases_went_out_with_the_skill_unchanged_no_test_runs(self):
        # Each release but the first ran only what the one before left, and main has reached every one of them.
        one = self.commit("one")
        self.go_out()
        two = self.commit("two")
        self.go_out()
        self.commit("only the site changed")
        out, kept = self.choose([(one, ran(t=True, u=True, v=True, w=False)), (two, ran(w=True))])
        self.assertEqual((out["tests"], kept, out["from"]), ("none", ["t", "u", "v", "w"], f"{two},{one}"))

    def test_after_a_release_went_out_new_wording_in_the_skill_runs_everything(self):
        one = self.commit("one")
        self.go_out()
        self.write(SKILL, "new words")
        self.commit("two")
        out, kept = self.choose([(one, ran(t=True, u=True, v=True, w=True))])
        self.assertEqual((out["tests"], kept, out["from"]), ("all", [], ""))

    def test_a_pass_whose_results_have_expired_is_run_again(self):
        one = self.commit("one")
        self.go_out()
        two = self.commit("two")
        self.go_out()
        self.commit("three")
        out, kept = self.choose([(one, ran(t=True, u=True)), (two, ran(v=True, w=True))], expired=(9,))
        self.assertEqual((out["tests"], kept), ("t,u", ["v", "w"]))
        out, kept = self.choose([(one, ran(t=True, u=True, v=True, w=True))], expired=(9,))
        self.assertEqual((out["tests"], kept), ("all", []))

    def test_a_pass_from_the_tests_after_a_merge_is_kept_and_a_failure_there_runs_again(self):
        one = self.commit("one")
        two = self.commit("two")
        self.commit("three")
        out, kept = self.choose([(one, ran(t=True, u=True, v=True, w=False)), (two, ran(u=False, w=True), AFTER_A_MERGE)])
        self.assertEqual((out["tests"], kept, out["from"]), ("u", ["t", "v", "w"], f"{two},{one}"))
        # A test that has changed since its pass runs again, whichever run the pass is from.
        self.write(f"{coverage.EVALS}/w/prompt.md", "harder")
        self.commit("four")
        out, kept = self.choose([(one, ran(t=True, u=True, v=True)), (two, ran(w=True), AFTER_A_MERGE)])
        self.assertEqual((out["tests"], kept), ("w", ["t", "u", "v"]))

    def test_a_run_by_hand_or_of_a_pull_request_lends_nothing(self):
        one = self.commit("one")
        for run in (a_run("measure.yml", "next"), a_run("coaching-tests.yml", "next", "pull_request")):
            self.assertEqual(self.choose([(one, ran(t=True, u=True, v=True, w=True), run)])[0]["tests"], "all")

    def test_no_run_older_than_every_tests_newest_result_is_read(self):
        one, two, three = self.commit("one"), self.commit("two"), self.commit("three")
        every = ran(t=True, u=True, v=True, w=True)
        self.choose([(one, every), (two, every), (three, ran(t=True), AFTER_A_MERGE)])
        with open(os.path.join(self.stand_in, "asked"), encoding="utf-8") as f:
            self.assertEqual(f.read().split(), ["artifacts", "run-89", "run-90"])

    def test_results_that_name_no_commit_on_next_lend_nothing(self):
        self.commit("one")
        self.assertEqual(self.choose([(A, ran(t=True, u=True, v=True, w=True))])[0]["tests"], "all")

    def test_with_no_earlier_release_or_other_coaches_everything_runs(self):
        one = self.commit("one")
        self.assertEqual(self.choose([])[0]["tests"], "all")
        self.assertEqual(self.choose([(one, ran(t=True, u=True, v=True, w=True))], "sonnet,sonnet")[0]["tests"], "all")


class RoundsBeforeTheMeasure(unittest.TestCase):
    def test_the_measure_waits_for_the_site_and_practice_rounds(self):
        self.assertIn("site-round", needs("measure"))
        self.assertEqual(needs("site-round"), ["look", "checks"])

    def test_the_measure_runs_only_when_the_rounds_passed_or_were_not_needed(self):
        # A release that changes nothing the site bundles skips the rounds inside site-round.yml, which then
        # ends "success", as the gate already counts it.
        self.assertTrue(runs_when("measure"))
        for ended in ("failure", "cancelled", "skipped"):
            self.assertFalse(runs_when("measure", site_round=ended), ended)
        self.assertFalse(runs_when("measure", tests="none"))
        self.assertFalse(runs_when("measure", checks="failure"))
        self.assertFalse(runs_when("measure", prior="failure"))
        self.assertFalse(runs_when("measure", cancelled=True))
        self.assertFalse(runs_when("measure", prepare=""))

    def test_the_gate_still_decides_when_the_rounds_failed_and_the_measure_did_not_run(self):
        self.assertTrue(runs_when("gate", site_round="failure", measure="skipped", confirm="skipped"))

    def test_the_issue_says_the_measure_did_not_run_because_a_round_failed(self):
        reasons, _ = release.gate(None, "failure")
        self.assertEqual(len(reasons), 1)
        self.assertIn("site round or a practice round did not pass", reasons[0])
        self.assertIn("measure did not run", reasons[0])
        # With the round passed, a measure that left nothing is its own fault.
        self.assertIn("left no results", release.gate(None, "success")[0][0])


if __name__ == "__main__":
    unittest.main()
