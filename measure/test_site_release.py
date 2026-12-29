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


if __name__ == "__main__":
    unittest.main()
