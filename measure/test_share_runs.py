"""Tests for share_runs.py: a run's kept replies reach a branch that any session can read with git,
since a run's artifacts are served from a host that sessions often can't reach."""
import os
import re
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import share_runs  # noqa: E402


def git(*args, cwd=None):
    return subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True, encoding="utf-8").stdout


def kept_run(root, test="opens-for-a-beginner", reply="First, the method."):
    """A folder laid out as MEASURE_KEEP leaves it: one folder per test, judged.json in each."""
    folder = os.path.join(root, f"full-run-{test}-sonnet")
    os.makedirs(folder)
    with open(os.path.join(folder, "judged.json"), "w", encoding="utf-8") as f:
        f.write('[{"verdicts": {}, "reply": "%s"}]' % reply)
    return root


def files_on(remote, branch):
    with tempfile.TemporaryDirectory() as tmp:
        git("clone", "-q", "--branch", branch, remote, tmp)
        found = set()
        for top, dirs, files in os.walk(tmp):
            dirs[:] = [d for d in dirs if d != ".git"]
            found |= {os.path.relpath(os.path.join(top, f), tmp) for f in files}
        return found


class ShareRuns(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.remote = os.path.join(self.tmp.name, "remote.git")
        git("init", "-q", "--bare", self.remote)
        os.environ.setdefault("GIT_AUTHOR_NAME", "test")
        os.environ.setdefault("GIT_AUTHOR_EMAIL", "test@example.com")
        os.environ.setdefault("GIT_COMMITTER_NAME", "test")
        os.environ.setdefault("GIT_COMMITTER_EMAIL", "test@example.com")

    def tearDown(self):
        self.tmp.cleanup()

    def src(self, name, **kw):
        return kept_run(os.path.join(self.tmp.name, name), **kw)

    def test_the_first_run_starts_the_branch(self):
        share_runs.share(self.src("a"), self.remote, "measure-runs", "101-1-full", "first run")
        self.assertEqual(files_on(self.remote, "measure-runs"),
                         {"101-1-full/full-run-opens-for-a-beginner-sonnet/judged.json"})

    def test_a_later_run_keeps_the_earlier_ones(self):
        share_runs.share(self.src("a"), self.remote, "measure-runs", "101-1-full", "first run")
        share_runs.share(self.src("b"), self.remote, "measure-runs", "102-1-full", "second run")
        self.assertEqual(files_on(self.remote, "measure-runs"),
                         {"101-1-full/full-run-opens-for-a-beginner-sonnet/judged.json",
                          "102-1-full/full-run-opens-for-a-beginner-sonnet/judged.json"})

    def test_the_branch_holds_only_runs(self):
        """It starts with no history of its own, so it carries none of the repo's other files."""
        share_runs.share(self.src("a"), self.remote, "measure-runs", "101-1-full", "first run")
        with tempfile.TemporaryDirectory() as tmp:
            git("clone", "-q", "--branch", "measure-runs", self.remote, tmp)
            self.assertEqual(git("rev-list", "--count", "HEAD", cwd=tmp).strip(), "1")

    def test_a_run_shared_twice_is_not_overwritten(self):
        share_runs.share(self.src("a", reply="first"), self.remote, "measure-runs", "101-1-full", "x")
        share_runs.share(self.src("b", reply="second"), self.remote, "measure-runs", "101-1-full", "x")
        self.assertEqual(files_on(self.remote, "measure-runs"),
                         {"101-1-full/full-run-opens-for-a-beginner-sonnet/judged.json",
                          "101-1-full-2/full-run-opens-for-a-beginner-sonnet/judged.json"})

    def test_a_push_that_lost_a_race_tries_again(self):
        """Two runs that end together: the second push is refused once, then lands on top of the first."""
        real = share_runs.push
        calls = []

        def racing(cwd, branch):
            if not calls:
                calls.append(1)
                share_runs.share(self.src("other"), self.remote, "measure-runs", "100-1-full", "other run")
                return False
            return real(cwd, branch)

        share_runs.push = racing
        try:
            share_runs.share(self.src("a"), self.remote, "measure-runs", "101-1-full", "first run")
        finally:
            share_runs.push = real
        self.assertEqual(files_on(self.remote, "measure-runs"),
                         {"100-1-full/full-run-opens-for-a-beginner-sonnet/judged.json",
                          "101-1-full/full-run-opens-for-a-beginner-sonnet/judged.json"})

    def test_nothing_to_share_pushes_nothing(self):
        empty = os.path.join(self.tmp.name, "empty")
        os.makedirs(empty)
        share_runs.share(empty, self.remote, "measure-runs", "101-1-full", "x")
        self.assertEqual(git("ls-remote", self.remote).strip(), "")


class TheWorkflowSharesEveryKeptRun(unittest.TestCase):
    """The measure's own jobs, which run the coach with secrets, keep a read-only token; only the job
    that shares the runs may push, and it holds no secret and runs no model."""

    def text(self, name):
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        with open(os.path.join(root, ".github", "workflows", name), encoding="utf-8") as f:
            return f.read()

    def job(self, text, name):
        """One job's lines: from its name to the next job's name."""
        rest = text[text.index(f"\n  {name}:\n") + 1:]
        m = re.search(r"\n  [a-z][a-z-]*:\n", rest)
        return rest if not m else rest[:m.start()]

    def test_the_share_job_pushes_both_kinds_of_run(self):
        share = self.job(self.text("measure.yml"), "share")
        self.assertIn("measure/share_runs.py", share)
        self.assertIn("measure-runs", share)
        self.assertIn("confirm-runs", share)
        self.assertRegex(share, r"contents: write")
        self.assertNotIn("secrets.", share.replace("secrets.GITHUB_TOKEN", ""))
        self.assertNotIn("environment:", share)

    def test_the_jobs_that_run_the_coach_cannot_push(self):
        t = self.text("measure.yml")
        for name in ("full", "confirm"):
            self.assertRegex(self.job(t, name), r"permissions:\s+contents: read", name)

    def test_the_release_lets_the_share_job_push(self):
        """A called workflow gets no more than its caller grants, so the release grants the write to
        the two jobs that call the measure, and to no other."""
        t = self.text("release.yml")
        for name in ("measure", "confirm"):
            self.assertRegex(self.job(t, name), r"permissions:\s+contents: write\s+actions: read", name)
        self.assertNotRegex(t[:t.index("\njobs:")], r"contents: write")
