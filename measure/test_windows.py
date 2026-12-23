"""The measure on Windows (Dec 23, 2026): Faa's own computer runs the paid proofs, and the first teaching
run there stopped before calling Claude, since Windows will not remove a file that is still open.

These tests stand Windows' rules in on Linux, so each fails here as it would there.

Run: python3 -m unittest discover -s measure -p 'test_*.py'
"""
import builtins
import contextlib
import io
import os
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import run_tests  # noqa: E402
from test_judge_record import LOG, Case, came, long_run, use  # noqa: E402

LLM = "---\ntype: llm\n---\n\nStatement A."
FREE = "---\ntype: regex\ntarget: last_message\npattern: 'x'\n---\n"


class OpenFilesStay(unittest.TestCase):
    """As on Windows: a file that is open can't be removed."""

    def test_the_judged_statements_are_taken_out_once_each_is_closed(self):
        held, real_open, real_remove = set(), builtins.open, os.remove

        class Held:
            def __init__(self, f, path):
                self.f, self.path = f, path
                held.add(path)

            def __enter__(self):
                return self.f

            def __exit__(self, *exc):
                held.discard(self.path)
                return self.f.__exit__(*exc)

            def __getattr__(self, name):
                return getattr(self.f, name)

        def windows_open(path, *a, **k):
            return Held(real_open(path, *a, **k), os.path.abspath(path))

        def windows_remove(path):
            if os.path.abspath(path) in held:
                raise PermissionError(32, "The process cannot access the file because it is being used", path)
            real_remove(path)

        with tempfile.TemporaryDirectory() as plugin:
            graders = os.path.join(plugin, run_tests.coverage.EVALS, "t", "graders")
            os.makedirs(graders)
            for name, text in (("01-judged.md", LLM), ("02-free.md", FREE)):
                with open(os.path.join(graders, name), "w", encoding="utf-8") as f:
                    f.write(text)
            with mock.patch.object(builtins, "open", windows_open), mock.patch.object(os, "remove", windows_remove):
                run_tests.leave_the_runner_free_checks(plugin)
            self.assertEqual(sorted(os.listdir(graders)), ["02-free.md", run_tests.TRACE_KEPT + ".md"])
            with open(os.path.join(graders, run_tests.TRACE_KEPT + ".md"), "rb") as f:
                self.assertNotIn(b"\r", f.read())


class WindowsPaths(Case):
    """Claude Code on Windows names files with backslashes, and the temporary folder may be named short
    (FAADIA~1) in the run's folder and long in the coach's own calls."""

    def changed(self, cwd, path):
        text = long_run(use(4, "Write", file_path=path, content="A new log."), came(4, "written"))
        text = text.replace('"cwd": "/tmp/claude-eval-x/home/cwd"', '"cwd": ' + run_tests.json.dumps(cwd), 1)
        record = self.record(text)
        return record, record.split("# The files the coach changed")[1]

    def test_a_card_saved_under_the_runs_folder_is_shown_as_it_was_left(self):
        cwd = "C:\\Users\\FAADIA~1\\AppData\\Local\\Temp\\claude-eval-1\\cwd"
        record, changed = self.changed(cwd, cwd + "\\training-log.md")
        self.assertIn("Write training-log.md: done", record)
        self.assertIn("A new log.", changed)

    def test_a_card_saved_under_the_folders_long_name_is_still_his_card(self):
        cwd = "C:\\Users\\FAADIA~1\\AppData\\Local\\Temp\\claude-eval-1\\cwd"
        path = "C:\\Users\\Faa Diallo\\AppData\\Local\\Temp\\claude-eval-1\\cwd\\training-log.md"
        record, changed = self.changed(cwd, path)
        self.assertIn("Write training-log.md: done", record)
        self.assertIn("A new log.", changed)

    def test_a_reading_of_the_skill_is_named_from_skills(self):
        text = long_run(use(4, "Read", file_path="C:\\Temp\\under-test-x\\skills\\apologetics-boot-camp\\SKILL.md"),
                        came(4, "THE SKILL"))
        self.assertIn('"file_path": "skills/apologetics-boot-camp/SKILL.md"', self.record(text))

    def test_a_file_outside_the_tests_own_is_never_taken_for_one(self):
        text = long_run(use(4, "Write", file_path="C:\\Users\\Faa Diallo\\notes.md", content="x"), came(4, "written"))
        self.assertNotIn("Write notes.md: done", self.record(text))
        self.assertIn(LOG.strip(), self.record(text))


class Checkout(unittest.TestCase):
    def test_a_windows_checkout_keeps_the_tests_and_the_skill_with_lf(self):
        root = run_tests.coverage.ROOT
        paths = ["measure/evals/teaches-a-new-tactic-first/place-files.sh",
                 "measure/evals/teaches-a-new-tactic-first/files/so-far.md",
                 "skills/apologetics-boot-camp/SKILL.md"]
        out = subprocess.run(["git", "-C", root, "check-attr", "eol", "--", *paths],
                             capture_output=True, encoding="utf-8", check=True).stdout
        self.assertEqual(out.count("eol: lf"), len(paths), out)

    def test_claude_code_is_found_by_its_windows_name(self):
        with mock.patch.object(run_tests.os, "name", "nt"):
            with mock.patch.object(run_tests.shutil, "which", lambda name: "C:\\npm\\claude.CMD"):
                self.assertEqual(run_tests.claude(), "C:\\npm\\claude.CMD")
            with mock.patch.object(run_tests.shutil, "which", lambda name: "C:\\bin\\claude.exe"):
                self.assertEqual(run_tests.claude(), "claude")

    def test_a_run_that_cant_all_be_kept_is_not_lost(self):
        def too_long(src, dest):
            raise run_tests.shutil.Error([(src, dest, "[WinError 206] The filename or extension is too long")])

        with tempfile.TemporaryDirectory() as keep, mock.patch.dict(os.environ, {"MEASURE_KEEP": keep}), \
                mock.patch.object(run_tests.shutil, "copytree", too_long), \
                contextlib.redirect_stdout(io.StringIO()) as said:
            run_tests.keep_run(keep, "full run", "t", "sonnet")
        self.assertIn("could not be kept", said.getvalue())


if __name__ == "__main__":
    unittest.main()
