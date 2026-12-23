"""Tests of the standing-measure guard (measure/standing.py), through its command line, on made-up
changes in a throwaway git repository. Run: python3 -m unittest discover -s measure -p 'test_*.py'"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, "standing.py")

STANDING = {
    "measure/test_example.py": "old test\n",
    "measure/checks.py": "checks\n",
    "measure/evals/a-test/PROMPT.md": "prompt\n",
    ".github/workflows/checks.yml": "name: checks\n",
    "site/test/auth.test.ts": "auth\n",
    "site/rounds/listening.mjs": "round\n",
    "site/rounds/heard.test.mjs": "heard\n",
    "site/package.json": "{}\n",
    "site/package-lock.json": "{}\n",
    "site/tsconfig.json": "{}\n",
    "site/scripts/fetch-rules.mjs": "pretest\n",
    "site/rounds/package.json": "{}\n",
    "site/rounds/round-file.mjs": "helper\n",
    "site/src/index.ts": "source\n",
    "measure/PLAN.md": "prose\n",
    "measure/README.md": "prose\n",
    "skills/x/SKILL.md": "skill\n",
}


def git(repo, *args):
    return subprocess.run(["git", "-C", repo, "-c", "user.name=t", "-c", "user.email=t@t", *args],
                          check=True, capture_output=True, encoding="utf-8").stdout.strip()


def write(repo, path, text):
    full = os.path.join(repo, path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "w", encoding="utf-8") as f:
        f.write(text)


class Guard(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.repo = self.tmp.name
        git(self.repo, "init", "-q", "-b", "next")
        for path, text in STANDING.items():
            write(self.repo, path, text)
        git(self.repo, "add", "-A")
        git(self.repo, "commit", "-q", "-m", "next")
        self.base = git(self.repo, "rev-parse", "HEAD")
        git(self.repo, "checkout", "-q", "-b", "pr")

    def tearDown(self):
        self.tmp.cleanup()

    def run_guard(self, base=None, body=None):
        git(self.repo, "add", "-A")
        git(self.repo, "commit", "-q", "--allow-empty", "-m", "pr")
        env = {k: v for k, v in os.environ.items() if k != "PR_BODY"} | ({} if body is None else {"PR_BODY": body})
        return subprocess.run([sys.executable, "-I", SCRIPT, base or self.base, "HEAD"], cwd=self.repo,
                              capture_output=True, encoding="utf-8", env=env)

    def test_C1_an_edited_existing_test_is_named(self):
        write(self.repo, "measure/test_example.py", "a weaker test\n")
        got = self.run_guard()
        self.assertEqual(got.returncode, 0, got.stdout + got.stderr)
        self.assertIn("measure/test_example.py", got.stdout)

    def test_C1_a_removed_workflow_is_named(self):
        os.remove(os.path.join(self.repo, ".github/workflows/checks.yml"))
        got = self.run_guard()
        self.assertEqual(got.returncode, 0, got.stdout + got.stderr)
        self.assertIn(".github/workflows/checks.yml", got.stdout)

    def test_C1_a_rename_names_the_old_file(self):
        git(self.repo, "mv", "site/test/auth.test.ts", "site/test/auth2.test.ts")
        got = self.run_guard()
        self.assertEqual(got.returncode, 0)
        self.assertIn("site/test/auth.test.ts", got.stdout)

    def test_C1_each_changed_file_is_named(self):
        write(self.repo, "measure/checks.py", "changed\n")
        write(self.repo, "site/rounds/listening.mjs", "changed\n")
        write(self.repo, "site/rounds/heard.test.mjs", "changed\n")
        write(self.repo, "measure/evals/a-test/PROMPT.md", "changed\n")
        got = self.run_guard()
        self.assertEqual(got.returncode, 0)
        for path in ("measure/checks.py", "site/rounds/listening.mjs", "site/rounds/heard.test.mjs",
                     "measure/evals/a-test/PROMPT.md"):
            self.assertIn(path, got.stdout)

    def test_C1_the_files_the_site_checks_and_rounds_run_through_are_named(self):
        through = ("site/package.json", "site/package-lock.json", "site/tsconfig.json",
                   "site/scripts/fetch-rules.mjs", "site/rounds/package.json", "site/rounds/round-file.mjs")
        for path in through:
            write(self.repo, path, "loosened\n")
        got = self.run_guard()
        self.assertEqual(got.returncode, 0, got.stdout + got.stderr)
        for path in through:
            self.assertIn(path, got.stdout)

    def test_the_sites_own_source_may_change(self):
        write(self.repo, "site/src/index.ts", "edited\n")
        got = self.run_guard()
        self.assertEqual(got.returncode, 0, got.stdout + got.stderr)

    def test_C1_a_change_made_on_next_after_the_branch_began_is_not_the_pull_requests(self):
        git(self.repo, "checkout", "-q", "next")
        write(self.repo, "measure/checks.py", "next moved\n")
        git(self.repo, "commit", "-qam", "next moves")
        git(self.repo, "checkout", "-q", "pr")
        write(self.repo, "measure/new_test_thing.py", "new\n")
        got = self.run_guard(base=git(self.repo, "rev-parse", "next"))
        self.assertEqual(got.returncode, 0, got.stdout + got.stderr)

    def test_C2_only_added_files_pass_new_tests_among_them(self):
        write(self.repo, "measure/test_new.py", "new test\n")
        write(self.repo, "site/test/new.test.ts", "new\n")
        write(self.repo, ".github/workflows/new.yml", "name: new\n")
        write(self.repo, "skills/y/SKILL.md", "a new skill\n")
        got = self.run_guard()
        self.assertEqual(got.returncode, 0, got.stdout + got.stderr)

    def held(self, body):
        got = self.run_guard(body=body)
        self.assertIn(got.returncode, (0, 1), got.stderr)
        return got.returncode == 1

    def test_a_change_to_the_teaching_waits_for_its_doctrine_check(self):
        write(self.repo, "skills/x/SKILL.md", "Christ is God the Son.\n")
        self.assertEqual(self.run_guard().returncode, 0, "a reviewer's own run is not held")
        at = f"## Doctrine check\n\nChecked at {git(self.repo, 'rev-parse', 'HEAD')}\n"
        agrees = "- Agrees: Christ is God the Son (John 1:1; Col. 2:9)\n"
        for settled in (agrees, (agrees + "\n## How\n\n- Unsure: which week\n").replace("\n", "\r\n"),
                        "- No claim changed: a comma\n",
                        "- Settled by the owner: a claim, https://github.com/o/r/issues/1#issuecomment-2\n"):
            self.assertFalse(self.held("Words.\n\n" + at + settled), settled)
        for open_ in ("", "Looks fine.\n", "- Agrees: the claim\n", "- Settled by the owner: a claim\n",
                      "- Unsure: another (Heb. 6:4)\n", "- Contradicts: a claim (John 1:1)\n", "- **Unsure:** x\n",
                      "- unsure: x\n", "- Unsure - x\n", "  - Unsure: x\n", "1. Unsure: x\n",
                      "### Open\n\n- Unsure: x\n", "\n## Doctrine check\n\n- Contradicts: x\n"):
            self.assertTrue(self.held("Words.\n\n" + at + (agrees if open_ else "") + open_), open_ or "no claims")
        self.assertTrue(self.held("Words.\n"))
        self.assertTrue(self.held("## Doctrine check\n\n" + agrees), "no commit named")

    def test_teaching_changed_after_its_check_is_checked_again(self):
        write(self.repo, "skills/x/SKILL.md", "Christ is God the Son.\n")
        self.run_guard()
        body = (f"## Doctrine check\n\nChecked at {git(self.repo, 'rev-parse', 'HEAD')[:10]}\n"
                "- Agrees: Christ is God the Son (John 1:1; Col. 2:9)\n")
        write(self.repo, "site/src/index.ts", "a mend elsewhere\n")
        self.assertFalse(self.held(body))
        write(self.repo, "skills/x/SKILL.md", "Christ is a creature.\n")
        self.assertTrue(self.held(body))
        self.assertTrue(self.held(body.replace("Checked at ", "Checked at 0")), "a commit that is not here")

    def test_a_change_with_no_teaching_needs_no_doctrine_check(self):
        write(self.repo, "measure/checks.py", "edited\n")
        self.assertEqual(self.run_guard(body="").returncode, 0)

    def test_prose_and_skills_may_change(self):
        write(self.repo, "measure/PLAN.md", "edited\n")
        write(self.repo, "measure/README.md", "edited\n")
        write(self.repo, "skills/x/SKILL.md", "edited\n")
        got = self.run_guard()
        self.assertEqual(got.returncode, 0, got.stdout + got.stderr)


class IntoMain(unittest.TestCase):
    """A pull request into main brings no teaching that the owner was not shown before a release (the owner,
    Dec 23, 2026). The guard runs from main's own copy, as on GitHub."""

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.repo = folder.name
        git(self.repo, "init", "-q", "-b", "main")
        for name in ("standing.py", "teaching.py", "release.py", "coverage.py"):
            with open(os.path.join(HERE, name), encoding="utf-8") as f:
                write(self.repo, f"measure/{name}", f.read())
        with open(os.path.join(HERE, "..", ".github", "workflows", "mason-digest.yml"), encoding="utf-8") as f:
            write(self.repo, ".github/workflows/mason-digest.yml", f.read())
        self.commit("site/src/index.ts", "source\n", "skills/x/SKILL.md", "one\n")

    def commit(self, *files):
        for path, text in zip(files[0::2], files[1::2]):
            write(self.repo, path, text)
        git(self.repo, "add", "-A")
        git(self.repo, "commit", "-q", "-m", "x")
        return git(self.repo, "rev-parse", "HEAD")

    def branch(self, name, start="main"):
        git(self.repo, "checkout", "-q", "-b", name, start)

    def held(self, *shown, mark="shown-before-release", body="", head="HEAD"):
        """Whether the guard holds the branch that is checked out, given the commits he was shown."""
        issues = [{"number": n, "user": {"login": "github-actions[bot]"}, "body": f"<!-- {mark} {sha} -->"}
                  for n, sha in enumerate(shown)]
        path = os.path.join(self.repo, ".git", "digests.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump(issues, f)
        got = subprocess.run([sys.executable, "-I", "measure/standing.py", "main", head], cwd=self.repo, encoding="utf-8",
                             capture_output=True, env={**os.environ, "PR_BODY": body, "DIGESTS": path})
        self.assertIn(got.returncode, (0, 1), got.stderr)
        self.assertEqual(got.stderr, "")
        self.assertEqual("does not go into main" in got.stdout, got.returncode == 1, got.stdout)
        return got.returncode == 1

    def test_a_site_fix_goes_straight_in(self):
        self.branch("fix")
        self.commit("site/src/index.ts", "mended\n", "measure/PLAN.md", "said\n")
        self.assertFalse(self.held())

    def test_teaching_that_went_round_next_is_held_whatever_its_body_says(self):
        self.branch("hotfix")
        at = self.commit("skills/x/SKILL.md", "two\n", "site/src/index.ts", "mended\n")
        self.assertTrue(self.held())
        self.assertTrue(self.held(body=f"## Doctrine check\n\nChecked at {at}\n- No claim changed: a comma\n"))
        git(self.repo, "rm", "-q", "skills/x/SKILL.md")
        self.commit()
        self.assertTrue(self.held(), "teaching taken away")

    def test_next_goes_into_main_once_its_teaching_was_shown(self):
        self.branch("next")
        shown = self.commit("skills/x/SKILL.md", "two\n")
        self.assertTrue(self.held())
        self.assertTrue(self.held(shown, mark="mason-digest"), "a weekly digest is not the list before a release")
        self.assertFalse(self.held(shown))
        self.commit("skills/x/SKILL.md", "three\n")
        self.assertTrue(self.held(shown), "teaching changed since he was shown it")

    def test_a_list_he_was_shown_still_counts_after_a_site_fix_went_into_main(self):
        self.branch("next")
        shown = self.commit("skills/x/SKILL.md", "two\n")
        git(self.repo, "checkout", "-q", "main")
        self.commit("site/src/other.ts", "a fix\n")
        self.assertFalse(self.held(shown, head="next"))
        self.assertTrue(self.held(head="next"))

    def test_teaching_in_a_file_with_an_accent_in_its_name_is_held(self):
        self.branch("hotfix")
        self.commit("skills/x/sops/oraci\u00f3n.md", "new\n")
        self.assertTrue(self.held())

    def test_a_hotfix_is_held_even_when_he_was_shown_something_of_next(self):
        self.branch("next")
        shown = self.commit("skills/x/SKILL.md", "two\n")
        self.branch("hotfix")
        self.commit("skills/x/SKILL.md", "another two\n")
        self.assertTrue(self.held(shown))

    def test_a_site_fix_cut_before_a_release_is_not_held_for_what_the_release_brought(self):
        self.branch("fix")
        self.commit("site/src/index.ts", "mended\n")
        git(self.repo, "checkout", "-q", "main")
        self.commit("skills/x/SKILL.md", "released\n")
        self.assertFalse(self.held(head="fix"))

    def test_the_workflow_runs_for_main_and_hands_it_what_he_was_shown(self):
        with open(os.path.join(HERE, "..", ".github", "workflows", "standing.yml"), encoding="utf-8") as f:
            text = f.read()
        self.assertIn("branches: [next, main]", text)
        # next requires the check by this name, and one commit can have a pull request into each branch.
        self.assertIn("base.ref == 'main' && 'Teaching for main (shown before a release)' || "
                      "'Standing measure (changed, renamed or removed)' }}", text)
        self.assertIn("DIGESTS: ${{ github.event.pull_request.base.ref == 'main' && 'digests.json' || '' }}", text)


if __name__ == "__main__":
    unittest.main()
