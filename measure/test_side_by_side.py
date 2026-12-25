"""The site rounds run side by side, each in a job of its own, and are joined into the files a release reads
(the owner, Dec 21, 2026: they took too long one after another).

The steps of .github/workflows/site-round.yml that pick, run and join the rounds are run here as GitHub would
run them, on the real scripts that pick, with a stand-in for the round itself (rounds/run.mjs). Nothing is sent.

Run: python3 -m unittest discover -s measure -p 'test_*.py'
"""
import json
import os
import re
import shutil
import subprocess
import tempfile
import unittest

from test_measure_engine import job, step

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEED = "0123456789abcdef0123456789abcdef01234567"
# The round, played by a script: it passes unless FAILS names its group, once ("islam:1") or twice ("islam:2"),
# and leaves nothing for a group in BREAKS.
ROUND = """
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const arg = (n) => process.argv[process.argv.indexOf("--" + n) + 1];
const group = process.argv.includes("--group") ? arg("group") : arg("round").split("/").pop().replace(".md", "");
if ((process.env.BREAKS ?? "").split(",").includes(group)) process.exit(1);
const tries = existsSync("tries-" + group) ? Number(readFileSync("tries-" + group, "utf8")) : 0;
writeFileSync("tries-" + group, String(tries + 1));
const asked = process.argv.includes("--topic") ? arg("topic") : "";
const topic = asked === "any" ? "any → picked-by-the-site" : asked;
const fails = Number((process.env.FAILS ?? "").split(",").find((f) => f.startsWith(group + ":"))?.split(":")[1] ?? 0);
writeFileSync(arg("out"), JSON.stringify({ topic, try: tries + 1, summary: `${group} on ${topic}` }));
console.log(`report of ${group}, try ${tries + 1}, asked for ${asked}`);
process.exit(tries < fails ? 1 : 0);
"""


def workflow():
    with open(os.path.join(ROOT, ".github", "workflows", "site-round.yml"), encoding="utf-8") as f:
        return f.read()


class SideBySide(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.top = self.tmp.name

    def machine(self, name):
        """A fresh runner's workspace, with the site's own picking scripts and the stand-in round."""
        work = os.path.join(self.top, name)
        rounds = os.path.join(work, "site", "rounds")
        shutil.copytree(os.path.join(ROOT, "site", "rounds"), rounds, ignore=shutil.ignore_patterns("node_modules"))
        shutil.copytree(os.path.join(ROOT, "site", "public"), os.path.join(work, "site", "public"))
        with open(os.path.join(rounds, "run.mjs"), "w", encoding="utf-8") as f:
            f.write(ROUND)
        return work

    def run_step(self, job_name, step_name, work, where="site", **env):
        _, script = step(job(workflow(), job_name), step_name)
        env = {**os.environ, "GITHUB_OUTPUT": os.path.join(work, "output"),
               "GITHUB_STEP_SUMMARY": os.path.join(work, "page.md"), **env}
        return subprocess.run([shutil.which("bash"), "-e", "-c", script], cwd=os.path.join(work, where), env=env,
                              capture_output=True, encoding="utf-8")

    def picks(self, practice="true", testers=""):
        work = self.machine("decide")
        done = self.run_step("decide", "Pick the practice and tester rounds", work, PRACTICE=practice,
                             TESTERS=testers, PRACTICE_SEED=SEED)
        if done.returncode:
            return None
        with open(os.path.join(work, "output"), encoding="utf-8") as f:
            return {k: json.loads(v) for k, v in (line.strip().split("=", 1) for line in f)}

    def practise(self, practice="true", lost=(), **env):
        """Each pick in a workspace of its own, then the joining job: (its result, the joined files, each job's exit)."""
        end = self.machine("join")
        exits = []
        for i, pick in enumerate(self.picks(practice)["practice"]):
            work = self.machine(f"part-{i}")
            exits.append(self.run_step("practice", "Practise", work, **pick, PRACTICE_SEED=SEED, **env).returncode)
            if pick["group"] not in lost and os.listdir(os.path.join(work, "practice-rounds")):
                shutil.copytree(os.path.join(work, "practice-rounds"), os.path.join(end, "parts", f"practice-part-{i}"))
        done = self.run_step("practice-results", "Put the practice rounds together", end, PRACTICE=practice,
                             PRACTICE_SEED=SEED)
        return done, os.path.join(end, "practice-rounds"), exits

    def test_a_release_gives_every_group_a_job_and_the_same_picks_each_time(self):
        first = self.picks()["practice"]
        shutil.rmtree(os.path.join(self.top, "decide"))
        self.assertEqual(self.picks()["practice"], first)
        with open(os.path.join(ROOT, "measure", "test-groups.json"), encoding="utf-8") as f:
            groups = {g for read in json.load(f).values() if read != "all" for g in read}
        self.assertEqual({p["group"] for p in first}, groups)
        self.assertEqual(sorted(p["topic"] for p in first), ["any"] * 3 + ["random"] * 4)  # half of seven, rounded down

    def test_what_is_asked_for_by_hand_still_picks_the_rounds(self):
        got = self.picks("islam:paul, jewish-people:any,atheism", "zealous,arguer")
        self.assertEqual(got["practice"], [{"group": "islam", "topic": "paul"}, {"group": "jewish-people", "topic": "any"},
                                           {"group": "atheism", "topic": "random"}])
        self.assertEqual(got["testers"], ["rounds/testers/zealous.md", "rounds/testers/arguer.md"])

    def test_none_asked_for_makes_no_job(self):
        self.assertEqual(self.picks("", ""), {"practice": [], "testers": []})

    def test_a_group_that_does_not_exist_fails_before_anything_is_spent(self):
        self.assertIsNone(self.picks("nobody:paul"))

    def test_the_joined_files_are_the_ones_a_release_reads(self):
        done, out, exits = self.practise()
        self.assertEqual((done.returncode, exits), (0, [0] * 7), done.stderr)
        groups = [p["group"] for p in self.practice_order()]
        self.assertEqual(sorted(os.listdir(out)), sorted(["summary.md"] + [g + e for g in groups for e in (".json", ".md")]))
        lines = [l for l in done.stdout.splitlines() if l.startswith("- ")]
        self.assertEqual([re.match(r"- ✅ (\S+) on", l).group(1) for l in lines], groups)

    def practice_order(self):
        shutil.rmtree(os.path.join(self.top, "decide"), ignore_errors=True)
        return self.picks()["practice"]

    def test_a_failed_round_runs_once_more_on_its_topic_and_its_first_try_is_kept(self):
        done, out, exits = self.practise("islam:any,atheism:logic", FAILS="islam:1")
        self.assertEqual((done.returncode, exits), (0, [0, 0]), done.stderr)
        self.assertIn("- ✅ (second try) islam on picked-by-the-site", done.stdout)
        with open(os.path.join(out, "islam-first-try.json"), encoding="utf-8") as f:
            self.assertEqual(json.load(f)["try"], 1)

    def test_a_round_that_fails_twice_fails_the_run_and_leaves_the_others(self):
        done, out, exits = self.practise("islam:paul,atheism:logic", FAILS="islam:2")
        self.assertEqual((done.returncode, exits), (1, [1, 0]))
        self.assertIn("- ❌ (twice) islam on paul", done.stdout)
        self.assertIn("- ✅ atheism on logic", done.stdout)

    def test_a_group_whose_job_left_nothing_fails_the_run(self):
        for how in ({"lost": ("islam",)}, {"BREAKS": "islam"}):
            done, out, _ = self.practise("islam:paul,atheism:logic", **how)
            self.assertEqual(done.returncode, 1, how)
            self.assertIn("- ❌ `islam` (`paul`): the round did not run", done.stdout)
            self.assertIn("- ✅ atheism on logic", done.stdout)
            for name in os.listdir(self.top):
                shutil.rmtree(os.path.join(self.top, name))

    def test_the_testers_sessions_are_joined_under_their_names(self):
        end = self.machine("join")
        files = self.picks("", "all")["testers"]
        for i, file in enumerate(files):
            work = self.machine(f"part-{i}")
            self.run_step("testers", "Train as the tester", work, FILE=file, CAP="1", BREAKS="harsh")
            shutil.copytree(os.path.join(work, "tester-rounds"), os.path.join(end, "tester-rounds"), dirs_exist_ok=True)
        done = self.run_step("tester-results", "Put the tester rounds together", end, where=".", PICKS=json.dumps(files))
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertIn("- `harsh`: the round did not run", done.stdout)
        self.assertEqual(len([l for l in done.stdout.splitlines() if l.startswith("- ")]), 4)
        self.assertIn("arguer.json", os.listdir(os.path.join(end, "tester-rounds")))


class TheJobs(unittest.TestCase):
    def body(self, name):
        return "\n".join(job(workflow(), name))

    def test_every_round_waits_only_for_the_decision(self):
        for name in ("round", "practice", "testers"):
            self.assertRegex(self.body(name), r"(?m)^    needs: decide$", name)

    def test_one_groups_failure_leaves_the_others_running(self):
        for name in ("practice", "testers"):
            self.assertIn("fail-fast: false", self.body(name))

    def test_how_many_run_at_once_is_limited(self):
        at_once = 1 + sum(int(re.search(r"max-parallel: (\d+)", self.body(n)).group(1)) for n in ("practice", "testers"))
        self.assertLessEqual(at_once, 9)

    def test_the_artifacts_keep_the_names_that_are_read(self):
        for name, artifact in (("round", "site-round"), ("practice-results", "practice-rounds"),
                               ("tester-results", "tester-rounds")):
            self.assertRegex(self.body(name), rf"(?m)^          name: {artifact}$")

    def test_the_jobs_that_only_join_hold_no_secret(self):
        for name in ("practice-results", "tester-results"):
            self.assertNotIn("secrets.", self.body(name))
            self.assertNotIn("environment:", self.body(name))


if __name__ == "__main__":
    unittest.main()
