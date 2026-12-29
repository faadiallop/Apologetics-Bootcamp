"""Blueprint #391, T6: a release judges the coach it puts live. The release script's commands, run on a repo of their
own, so that no test here depends on this repo's setting (C33).
Run: python3 -m unittest discover -s measure -p 'test_*.py'"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import coverage  # noqa: E402

SONNET = {"model": "claude-sonnet-5-5", "effort": "low", "thinking": True, "helps": False}
HAIKU = {"model": "claude-haiku-5-5", "effort": "low", "thinking": True, "helps": False}
APP = ("asks-for-material-without-naming-the-fetch", "goes-on-quietly-when-github-fails",
       "reads-the-bank-before-playing-the-member")
TESTS = ("t", "u") + APP


def setting(training=SONNET, practice=SONNET):
    return {"training": training, "practice": practice}


class Repo(unittest.TestCase):
    """A repo holding this branch's scripts, two tests asked the site's way and the three asked the app's."""

    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.dir = d.name
        self.repo = os.path.join(d.name, "repo")
        os.makedirs(self.repo)
        self.git("init", "-q", "-b", "main")
        for name in os.listdir(HERE):
            if name.endswith(".py") and not name.startswith("test_"):
                shutil.copy(os.path.join(HERE, name), self.path("measure", name))
        for t in TESTS:
            self.write(f"{coverage.EVALS}/{t}/case.yaml", "x")
            self.write(f"{coverage.EVALS}/{t}/prompt.md", "x")
        self.table = {t: {"how": "app"} if t in APP else {"how": "turn", "group": "islam"} for t in TESTS}
        self.write("measure/site-tests.json", json.dumps(self.table))

    def path(self, *parts):
        full = os.path.join(self.repo, *parts)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        return full

    def write(self, path, text):
        with open(self.path(path), "w", encoding="utf-8") as f:
            f.write(text)

    def git(self, *args):
        return subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@example.com", *args], cwd=self.repo,
                              capture_output=True, encoding="utf-8", check=True).stdout.strip()

    def commit(self, coaches=None, text="x"):
        """A commit of the repo as it stands; coaches: the setting to commit, a dict or the file's own text."""
        if coaches is not None:
            self.write("site/coach.json", coaches if isinstance(coaches, str) else json.dumps(coaches))
        self.write("notes.txt", text + os.urandom(4).hex())
        self.git("add", "-A")
        self.git("commit", "-q", "-m", text)
        return self.git("rev-parse", "HEAD")

    def release(self, *args):
        return subprocess.run([sys.executable, self.path("measure", "release.py"), *args], cwd=self.repo,
                              capture_output=True, encoding="utf-8")


class TheRunsName(Repo):
    """C29 (the first step) and C27 (a typed coach): `release.py name`."""

    def named(self, coaches, typed=""):
        return self.release("name", self.commit(coaches), "--typed", typed)

    def test_c27_the_coach_that_ships_is_named_sonnet_and_any_other_site(self):
        for coaches, want in ((setting(), "sonnet"), (setting(practice=HAIKU), "sonnet"), (setting(HAIKU), "site"),
                              (setting(dict(SONNET, effort="high")), "site"), (setting(dict(SONNET, helps=True)), "site")):
            done = self.named(coaches)
            self.assertEqual((done.returncode, done.stdout.strip()), (0, want), (coaches, done.stderr))

    def test_c26_a_commit_with_no_setting_has_the_coach_that_ships(self):
        done = self.release("name", self.commit())
        self.assertEqual((done.returncode, done.stdout.strip()), (0, "sonnet"), done.stderr)

    def test_c29_a_setting_that_cannot_be_read_stops_and_says_why(self):
        for bad in ("{not json", {"training": SONNET}, setting(dict(HAIKU, effort="most")),
                    setting(practice=dict(HAIKU, thinking="yes")), setting(dict(HAIKU, model="")),
                    setting({k: v for k, v in HAIKU.items() if k != "helps"}), "[]"):
            done = self.named(bad)
            self.assertEqual((done.returncode, done.stdout), (1, ""), (bad, done.stderr))
            self.assertIn("site/coach.json", done.stderr)
            self.assertNotIn("Traceback", done.stderr)

    def test_c29_a_git_error_is_not_taken_for_a_missing_setting(self):
        self.commit()
        done = self.release("name", "f" * 40)
        self.assertNotIn(done.returncode, (0, 3))
        self.assertEqual(done.stdout, "")
        self.assertIn("git could not read", done.stderr)

    def test_c27_a_typed_coach_asked_the_other_way_or_not_the_settings_stops(self):
        for coaches, typed in ((setting(HAIKU), "sonnet"), (setting(HAIKU), "site,sonnet"), (setting(), "site"),
                               (setting(), "site:haiku:low"), (setting(HAIKU), "site:haiku:high"),
                               (setting(HAIKU), "site:sonnet:low"), (setting(HAIKU), "site:haiku:low:helps")):
            done = self.named(coaches, typed)
            self.assertEqual((done.returncode, done.stdout), (3, ""), (coaches, typed, done.stderr))
            self.assertIn(typed.split(",")[-1], done.stderr)

    def test_c27_a_typed_coach_that_agrees_goes_on(self):
        for coaches, typed, want in ((setting(), "sonnet,sonnet", "sonnet"), (setting(), "haiku", "sonnet"),
                                     (setting(HAIKU), "site", "site"), (setting(HAIKU), "site:haiku:low", "site")):
            done = self.named(coaches, typed)
            self.assertEqual((done.returncode, done.stdout.strip()), (0, want), (coaches, typed, done.stderr))


def row(test, coach="sonnet", passes=True, asked=None, answered=None, **more):
    """A result's row. asked "site" or "app" says how it was asked; answered: the coach that answered."""
    out = {"test": test, "coach": coach, "cost": 1.0, "verdicts": {"01": {"passes": passes, "reason": ""}}}
    if asked:
        out["asked"] = asked
    if answered:
        out.update(answered)
    return {**out, **more}


def site_row(test, answered=HAIKU, **more):
    return row(test, "site", asked="site", answered=answered, **more)


class TheIssue(Repo):
    def test_c29_the_issue_for_a_setting_that_cannot_be_read_gives_the_reason(self):
        self.write("why.md", "- site/coach.json is not JSON.\n")
        done = self.release("failure", "look", "", "", "u", "--why", "setting", "--reasons", "why.md")
        self.assertIn("site/coach.json is not JSON.", done.stdout, done.stderr)


class TheOwnerIsShown(Repo):
    def test_c31_a_change_to_the_setting_is_teaching_that_a_release_waits_on(self):
        with open(os.path.join(HERE, "..", ".github", "workflows", "mason-digest.yml"), encoding="utf-8") as f:
            self.write(".github/workflows/mason-digest.yml", f.read())
        base = self.commit(setting())
        head = self.commit(setting(HAIKU))
        self.write("issues.json", "[]")
        done = self.release("unread", "issues.json", base, head)
        self.assertEqual((done.returncode, done.stdout.strip()), (0, "site/coach.json"), done.stderr)


class ChoosingWhatToAsk(Repo):
    """C26 and C28: `release.py reuse-plan` and `undecided`."""

    def results(self, name, rev, rows):
        path = os.path.join(self.dir, name)
        with open(path, "w", encoding="utf-8") as f:
            json.dump({"rev": rev, "results": rows}, f)
        return path

    def plan(self, new, *results):
        """(the tests asked, the tests whose pass is kept), given earlier runs, newest first."""
        out, sources = os.path.join(self.dir, "kept.json"), os.path.join(self.dir, "from.txt")
        done = self.release("reuse-plan", new, *results, "--kept-out", out, "--from-out", sources)
        self.assertEqual(done.returncode, 0, done.stderr)
        with open(out, encoding="utf-8") as f:
            kept = sorted(r["test"] for r in json.load(f))
        asked = done.stdout.strip()
        return sorted(TESTS if asked == "all" else [t for t in asked.split(",") if t]), kept

    def every(self, coaches=setting(HAIKU), make=site_row, rows=None):
        """An earlier run at a commit with this setting, in which every test passed."""
        one = self.commit(coaches)
        rows = rows or [make("t"), make("u")] + [row(t, "site", asked="app") for t in APP]
        return self.results("one.json", one, rows)

    def test_c28_passes_asked_the_sites_way_of_the_same_coach_count(self):
        dated = dict(HAIKU, model="claude-haiku-5-5-20261001")
        old = self.every(make=lambda t: site_row(t, dated))
        self.assertEqual(self.plan(self.commit(), old), ([], sorted(TESTS)))

    def test_c28_the_apps_passes_count_for_the_three_alone(self):
        old = self.every(make=row)
        self.assertEqual(self.plan(self.commit(), old), (["t", "u"], sorted(APP)))

    def test_c28_an_earlier_pass_of_the_three_counts_under_either_name(self):
        for coaches in (setting(HAIKU), setting()):
            old = self.every(coaches, rows=[row(APP[0]), row(APP[1], "site", asked="app"), row(APP[2])])
            self.assertEqual(self.plan(self.commit(), old)[1], sorted(APP), coaches)

    def test_c28_a_pass_of_another_coach_does_not_count(self):
        for change in ({"model": "claude-haiku-6"}, {"effort": "medium"}, {"thinking": False}, {"helps": True}):
            old = self.every(make=lambda t: site_row(t, dict(HAIKU, **change)))
            self.assertEqual(self.plan(self.commit(), old)[0], ["t", "u"], change)

    def test_c28_a_result_asked_another_way_neither_counts_nor_hides_a_pass(self):
        old = self.every()
        for newer in ([row("t", passes=False), row("u", passes=False)],
                      [site_row("t", SONNET, passes=False), site_row("u", SONNET, passes=False)]):
            later = self.results("two.json", self.commit(), newer)
            new = self.commit()
            self.assertEqual(self.plan(new, later, old), ([], sorted(TESTS)), newer)
            done = self.release("undecided", new, later)
            self.assertEqual(done.stdout.strip().split(","), sorted(TESTS), done.stderr)

    def test_c28_after_the_setting_goes_back_the_sites_results_neither_count_nor_hide(self):
        old = self.every(setting(), rows=[row(t) for t in TESTS])
        later = self.results("two.json", self.commit(setting(HAIKU)), [site_row("t", passes=False), site_row("u")])
        new = self.commit(setting())
        self.assertEqual(self.plan(new, later, old), ([], sorted(TESTS)))
        self.assertEqual(self.plan(new, later)[0], sorted(TESTS))

    def test_c28_the_row_for_a_test_that_never_finished_hides_as_today(self):
        old = self.every()
        unfinished = {"test": "t", "coach": "site", "verdicts": {}, "cost": 0.0,
                      "error": "not run: its share of the tests left no result"}
        later = self.results("two.json", self.commit(), [unfinished])
        self.assertEqual(self.plan(self.commit(), later, old)[0], ["t"])

    def unfinished(self, coach, coaches):
        rows = [{"test": t, "coach": coach, "verdicts": {}, "cost": 0.0, "error": "no result"} for t in ("t", "u")]
        return self.results("two.json", self.commit(coaches), rows)

    def test_c28_an_unfinished_run_of_the_sites_hides_no_sonnet_pass_once_the_setting_goes_back(self):
        old = self.every(setting(), rows=[row(t) for t in TESTS])
        for coach in ("site", "site:haiku:low"):
            later = self.unfinished(coach, setting(HAIKU))
            self.assertEqual(self.plan(self.commit(setting()), later, old), ([], sorted(TESTS)), coach)

    def test_c28_an_unfinished_sonnet_run_hides_no_pass_of_the_sites(self):
        old = self.every()
        later = self.unfinished("sonnet", setting())
        self.assertEqual(self.plan(self.commit(setting(HAIKU)), later, old), ([], sorted(TESTS)))

    def test_c28_a_change_to_what_the_42_read_asks_them_again_and_not_the_three(self):
        for path in ("site/src/coach.ts", "site/prompts/coach-on-the-site.md", "site/schema.sql", "site/package.json",
                     "site/package-lock.json", "site/local/coach-bridge.mjs", "site/local/coach-tools.mjs",
                     "site/conversations/turn.ts", "measure/ask_tests.py", "site/scripts/fetch-rules.mjs"):
            old = self.every()
            with open(self.path(path), "a", encoding="utf-8") as f:
                f.write("\n# changed\n")
            self.assertEqual(self.plan(self.commit(), old), (["t", "u"], sorted(APP)), path)

    def test_c28_what_the_42_do_not_read_asks_nothing_again(self):
        old = self.every()
        for path in ("site/public/sw.js", "site/rounds/run.mjs", "site/test/a.test.ts", "site/verses/bsb.json"):
            self.write(path, "changed")
        self.assertEqual(self.plan(self.commit(), old)[0], [])

    def page(self, islam="Muslims", atheism="atheists", said="I want to train to talk with ${MEMBERS_OF[g]}.",
             title="Boot camp"):
        self.write("site/public/index.html", f'<title>{title}</title>\nconst MEMBERS_OF = {{islam: "{islam}", '
                   f'atheism: "{atheism}"}};\nconverse(`{said}`);\n')

    def test_c28_the_words_the_command_takes_from_the_page_ask_again_the_tests_they_begin(self):
        self.table["u"]["group"] = "atheism"
        self.write("measure/site-tests.json", json.dumps(self.table))
        for change, asked in (({"islam": "a Muslim"}, ["t"]), ({"atheism": "an atheist"}, ["u"]),
                              ({"said": "I want to train to talk with ${MEMBERS_OF[g]} today."}, ["t", "u"]),
                              ({"title": "Another"}, [])):
            self.page()
            old = self.every()
            self.page(**change)
            self.assertEqual(self.plan(self.commit(), old)[0], asked, change)

    def test_c28_of_the_table_only_the_tests_own_line(self):
        old = self.every()
        self.table["u"]["group"] = "atheism"
        self.write("measure/site-tests.json", json.dumps(self.table))
        self.assertEqual(self.plan(self.commit(), old)[0], ["u"])

    def test_c26_with_the_setting_that_ships_the_sites_code_asks_nothing_again(self):
        old = self.every(setting(), rows=[row(t) for t in TESTS])
        self.write("site/src/coach.ts", "changed")
        self.write("measure/ask_tests.py", "changed")
        self.assertEqual(self.plan(self.commit(), old), ([], sorted(TESTS)))


def report(coach="haiku:low", models=("claude-haiku-5-5",), cost=0.4, **more):
    """A round's report (site/rounds/run.mjs), as far as the release reads it."""
    return {"coach": coach, "figures": {"models": list(models)}, "cost_usd": cost, "pass": True, **more}


HAIKU_ROUND = report()
SONNET_ROUND = report("sonnet:low", ("claude-sonnet-5-5",))


class Rounds(Repo):
    def put(self, path, data):
        if data is not None:
            self.write(path, data if isinstance(data, str) else json.dumps(data))

    def rounds(self, site=None, practice=None, not_run=False):
        """The rounds' files as the release's gate downloads them. practice: {name: report}."""
        for d in ("site-round", "practice-rounds"):
            shutil.rmtree(os.path.join(self.repo, d), ignore_errors=True)
        if not_run:
            self.put("site-round/site-round.md", "Site round not run: this release changes nothing the site bundles.\n")
            return
        if site is not None:
            self.put("site-round/site-round.md", "## Site round: x\n")
            self.put("site-round/site-round.json", site)
        if practice is not None:
            names = [n for n in practice if not n.endswith("-first-try")]
            self.put("practice-rounds/summary.md", "## Practice rounds\n\n" + "".join(f"- {n}\n" for n in names))
            for name, data in practice.items():
                self.put(f"practice-rounds/{name}.json", data)


class TheGate(Rounds):
    """C29, and C26 where the coach ships: `release.py gate`."""

    def gate(self, coaches, rows, confirm=None, round_result="success"):
        verdicts = {r["test"]: {s: "pass" if v["passes"] else "fail" for s, v in r["verdicts"].items()} for r in rows}
        self.put("results.json", {"results": rows, "verdicts": verdicts})
        args = ["gate", "results.json", round_result, "--rev", self.commit(coaches)]
        if confirm is not None:
            self.put("confirm.json", {"results": confirm, "verdicts": {
                r["test"]: {s: "pass" if v["passes"] else "fail" for s, v in r["verdicts"].items()} for r in confirm}})
            args += ["--confirm", "confirm.json"]
        return self.release(*args)

    def measured(self, answered=HAIKU):
        return [site_row("t", answered), site_row("u", answered)] + [row(t, "site", asked="app") for t in APP]

    def goes(self, done):
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)

    def stops(self, done, *names):
        self.assertEqual(done.returncode, 1, done.stdout + done.stderr)
        self.assertNotIn("Traceback", done.stderr)
        for name in names:
            self.assertIn(name, done.stdout)

    def passed(self, **change):
        self.rounds(HAIKU_ROUND, {"islam": SONNET_ROUND}, **change)

    def test_c29_it_goes_when_the_42_and_the_rounds_were_answered_by_the_settings_coaches(self):
        self.passed()
        dated = dict(HAIKU, model="claude-haiku-5-5-20261001")
        self.goes(self.gate(setting(HAIKU), self.measured(dated)))

    def test_c29_one_of_the_42_answered_by_another_coach_stops_it(self):
        self.passed()
        for change in ({"model": "claude-sonnet-5-5"}, {"effort": "high"}, {"thinking": False}, {"helps": True}):
            rows = self.measured()
            rows[1].update(change)
            self.stops(self.gate(setting(HAIKU), rows), "`u`")

    def test_c29_one_of_the_42_that_does_not_say_which_answered_stops_it(self):
        self.passed()
        for unsaid in (row("u"), row("u", "site", asked="app"), site_row("u", {k: v for k, v in HAIKU.items() if k != "model"})):
            self.stops(self.gate(setting(HAIKU), [site_row("t"), unsaid]), "`u`")

    def test_c29_an_answer_left_ungraded_still_counts_as_answered(self):
        self.passed()
        ungraded = site_row("u", SONNET, verdicts={}, error="not graded, since the judge gave no vote: 01")
        self.put("confirm.json", None)
        done = self.gate(setting(HAIKU), [site_row("t"), ungraded], confirm=[site_row("u")])
        self.stops(done, "names for training", "`u`")

    def test_c29_the_run_again_is_held_to_the_same_coach(self):
        self.passed()
        rows = self.measured()
        rows[0]["verdicts"]["01"]["passes"] = False
        self.goes(self.gate(setting(HAIKU), rows, confirm=[site_row("t")]))
        self.stops(self.gate(setting(HAIKU), rows, confirm=[row("t")]), "`t`")
        self.stops(self.gate(setting(HAIKU), rows, confirm=[site_row("t", SONNET)]), "`t`")

    def test_c29_a_round_answered_by_another_coach_stops_it(self):
        for site, practice, name in ((report(models=("claude-sonnet-5-5",)), SONNET_ROUND, "site round"),
                                     (report(models=("claude-haiku-5-5", "claude-sonnet-5-5")), SONNET_ROUND, "site round"),
                                     (report(models=()), SONNET_ROUND, "site round"),
                                     (report("haiku:high"), SONNET_ROUND, "site round"),
                                     (HAIKU_ROUND, HAIKU_ROUND, "islam"), (HAIKU_ROUND, "not json", "islam")):
            self.rounds(site, {"islam": practice})
            self.stops(self.gate(setting(HAIKU), self.measured()), name)

    def test_c29_once_practices_coach_is_another_the_rounds_are_held_to_it_and_the_tests_are_not(self):
        rows = [row(t) for t in TESTS]
        self.rounds(SONNET_ROUND, {"islam": report()})
        self.goes(self.gate(setting(practice=HAIKU), rows))
        self.rounds(SONNET_ROUND, {"islam": SONNET_ROUND})
        self.stops(self.gate(setting(practice=HAIKU), rows), "islam")

    def test_c29_a_round_that_passed_and_left_no_report_stops_it(self):
        for site, practice in ((None, {"islam": SONNET_ROUND}), (HAIKU_ROUND, None), (HAIKU_ROUND, {})):
            self.rounds(site, practice)
            self.stops(self.gate(setting(HAIKU), self.measured()), "report")
        self.passed()
        os.remove(self.path("practice-rounds", "islam.json"))
        self.stops(self.gate(setting(HAIKU), self.measured()), "report")

    def test_c29_the_report_of_a_first_try_that_failed_is_left_out(self):
        self.rounds(HAIKU_ROUND, {"islam": SONNET_ROUND, "islam-first-try": report(models=())})
        self.goes(self.gate(setting(HAIKU), self.measured()))

    def test_c29_a_release_that_ran_no_rounds_is_judged_as_today(self):
        self.rounds(not_run=True)
        self.goes(self.gate(setting(HAIKU), self.measured()))
        self.stops(self.gate(setting(HAIKU), self.measured(), round_result="failure"), "did not pass")

    def test_c29_a_setting_that_cannot_be_read_stops_it_and_says_why(self):
        self.stops(self.gate("{not json", self.measured()), "site/coach.json")

    def test_c26_with_the_coaches_that_ship_nothing_is_judged_by_who_answered(self):
        self.rounds()
        self.goes(self.gate(setting(), [row(t) for t in TESTS]))
        self.rounds(report(models=()), {})
        self.goes(self.gate(setting(), [row(t) for t in TESTS]))


class TheRecord(Rounds):
    """C30: `release.py summary`, the release's record, made from sample reports."""

    def record(self, coaches):
        base = self.commit(coaches, "base")
        done = self.release("summary", base, self.commit(None, "next"))
        self.assertEqual(done.returncode, 0, done.stderr)
        return done.stdout.split("## The coaches")[1].split("\n## ")[0]

    def test_c30_the_record_names_both_coaches_and_what_their_rounds_cost(self):
        self.rounds(report(cost=0.42), {"islam": report(cost=0.5), "atheism": report(cost=0.25),
                                        "atheism-first-try": report(cost=0.1)})
        training, practice = [line for line in self.record(setting(HAIKU, SONNET)).splitlines() if line.startswith("- ")]
        for words in ("Training", "claude-haiku-5-5", "effort low", "thinking on", "helps off", "$0.42"):
            self.assertIn(words, training)
        for words in ("Practice", "claude-sonnet-5-5", "$0.85"):  # a first try that failed cost money too
            self.assertIn(words, practice)

    def test_c30_without_a_report_it_says_that_no_cost_was_reported(self):
        self.rounds(not_run=True)
        said = self.record(setting())
        self.assertEqual(said.count("no cost"), 2, said)
        self.assertNotIn("$", said)


if __name__ == "__main__":
    unittest.main()
