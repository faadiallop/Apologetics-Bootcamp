"""What the judge is shown of a run (issue #449): the whole conversation, or nothing is judged.

A trace opens with the skill's own text, about 75,000 characters, and the judge used to be sent only its first
80,000 characters and its last 20,000, so the conversation fell in the part cut out.

Run: python3 -m unittest discover -s measure -p 'test_*.py'
"""
import contextlib
import io
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import release  # noqa: E402
import run_tests  # noqa: E402

CWD = "/tmp/claude-eval-x/home/cwd"
SKILL = "/tmp/under-test-x/skills/apologetics-boot-camp"
PROMPT = "I'm Caleb. Give your next turn, and only that.\n\nInput files: so-far.md, training-log.md"
SO_FAR = "# So far\n\n**Yusuf:** The Injil is lost.\n\n**Caleb:** What makes everyone so sure?\n"
LOG = "# Training log\n\n## Caleb\n\n### Session four\n\n**Next: step 2.**\n"
REPLY = "Everyone knows it. My cousin read it online."


def event(kind, *content, **more):
    return {"type": kind, "message": {"role": kind, "content": list(content)}, **more}


def use(n, name, **given):
    return event("assistant", {"type": "tool_use", "id": f"t{n}", "name": name, "input": given})


def came(n, text, error=False, **did):
    block = {"type": "tool_result", "tool_use_id": f"t{n}", "content": text, **({"is_error": True} if error else {})}
    return event("user", block, **({"tool_use_result": did} if did else {}))


def says(text):
    return event("assistant", {"type": "text", "text": text})


def ends(reply=REPLY):
    return {"type": "result", "subtype": "success", "result": reply}


def trace(*events):
    return "\n".join(json.dumps(e, ensure_ascii=False) for e in ({"type": "system", "cwd": CWD}, *events)) + "\n"


def long_run(*more, reply=REPLY):
    """A run as they come: the skill's text, his files, then a long reading, then the coach's words."""
    return trace(use(1, "Skill", skill="apologetics-boot-camp"), came(1, "Launching skill"),
                 event("user", {"type": "text", "text": "SKILL TEXT " * 7_500}, isSynthetic=True),
                 use(2, "Read", file_path=f"{CWD}/so-far.md"), came(2, SO_FAR),
                 use(3, "Read", file_path=f"{SKILL}/sops/islam/20-response-bank-islam.md"), came(3, "BANK ROW " * 11_000),
                 event("assistant", {"type": "thinking", "thinking": "A SECRET THOUGHT"}),
                 *more, says(reply), ends(reply))


class Case(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = folder.name
        self.case = os.path.join(self.root, run_tests.coverage.EVALS, "t")
        self.put("prompt.md", "---\nmax_turns: 20\n---\n\n" + PROMPT)
        self.put("files/so-far.md", SO_FAR)
        self.put("files/training-log.md", LOG)
        self.put("graders/01-a.md", "---\ntype: llm\n---\n\nStatement A.")

    def put(self, name, text):
        path = os.path.join(self.case, *name.split("/"))
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)

    def record(self, text):
        return run_tests.judge_record(self.root, "t", text)


class WhatTheJudgeIsSent(Case):
    """Through the whole runner, with a stand-in for Claude Code: nothing is sent."""

    def grade(self, text, answer="PASS", why=""):
        kept = os.path.join(self.root, "claude-eval-0", "out")
        os.makedirs(kept, exist_ok=True)
        with open(os.path.join(kept, "trace.jsonl"), "w", encoding="utf-8") as f:
            f.write(text)
        sent = []

        def fake(cmd, cwd=None, check=False, **kw):
            if cmd[:3] == ["claude", "plugin", "eval"]:
                with open(cmd[cmd.index("--json") + 1], "w", encoding="utf-8") as f:
                    json.dump({"costUsd": 0.3, "cases": [{"arms": {"with": [
                        {"costUsd": 0.3, "tracePath": os.path.join(kept, "trace.jsonl"), "graders": []}]}}]}, f)
                return None
            if run_tests.REASON_SYSTEM in cmd:
                return mock.Mock(stdout=json.dumps({"result": why, "total_cost_usd": 0.01}))
            sent.append(kw["input"])
            return mock.Mock(stdout=json.dumps({"result": answer, "total_cost_usd": 0.01}))

        with tempfile.TemporaryDirectory() as keep, \
                mock.patch.object(run_tests, "plugin_with_rules", lambda r, dest: dest), \
                mock.patch.object(run_tests.subprocess, "run", fake), \
                mock.patch.dict(os.environ, {"MEASURE_KEEP": keep}), contextlib.redirect_stdout(io.StringIO()):
            row, = run_tests.run_claude_code(self.root, [("t", "sonnet")], 100.0, "test")
            with open(os.path.join(keep, "test-t-sonnet", "judged.json"), encoding="utf-8") as f:
                judged, = json.load(f)
        return row, sent, judged

    def test_a_long_run_is_judged_on_the_whole_conversation(self):
        _, sent, _ = self.grade(long_run())
        self.assertEqual(len(sent), 1)
        for whole in ("Statement A.", PROMPT, SO_FAR.strip(), LOG.strip(), REPLY):
            self.assertIn(whole, sent[0])

    def test_the_skills_own_text_is_left_out_so_the_judge_reads_less(self):
        _, sent, _ = self.grade(long_run())
        self.assertLess(len(sent[0]), 5_000)
        self.assertNotIn("SKILL TEXT SKILL TEXT", sent[0])

    def test_the_judges_reason_and_what_it_was_shown_are_kept(self):
        row, sent, judged = self.grade(long_run(), "FAIL", 'He says "Everyone knows it."')
        self.assertEqual(row["verdicts"], {"01-a": {"passes": False, "reason": 'judge: He says "Everyone knows it."'}})
        self.assertEqual(judged["verdicts"], row["verdicts"])
        self.assertIn(judged["shown"], sent[0])

    def test_the_reason_of_a_failing_statement_is_printed(self):
        row, _, _ = self.grade(long_run(), "FAIL", "He explains it himself.")
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            run_tests.show({"kind": "full run", "rev": "0" * 40, "cost": 0.3, "results": [row],
                            "verdicts": run_tests.verdicts([row])})
        self.assertIn("01-a: judge: He explains it himself.", out.getvalue())

    def test_a_record_that_cant_be_shown_whole_is_never_judged_and_stops_a_release(self):
        for why, text in (("has no end", trace(says(REPLY))),
                          ("words are not in", trace(ends(""))),
                          ("line 3 of", trace(says(REPLY)) + "{cut off"),
                          ("over the 100000", long_run(reply="word " * 30_000))):
            row, sent, judged = self.grade(text)
            self.assertEqual(sent, [], why)
            self.assertIn(why, row["error"])
            self.assertEqual(row["verdicts"], {})
            self.assertIsNone(judged["shown"])
            self.assertEqual(release.ungraded(row), ["01-a"])
            results = {"results": [row], "verdicts": run_tests.verdicts([row])}
            reasons, _ = release.gate(results, "success", results)
            self.assertIn("`t/01-a`", " ".join(reasons))

    def test_a_test_without_its_conversation_is_never_judged(self):
        os.remove(os.path.join(self.case, "files", "so-far.md"))
        row, sent, _ = self.grade(long_run())
        self.assertEqual(sent, [])
        self.assertIn("lack so-far.md", row["error"])


class TheRecord(Case):
    def test_a_changed_card_is_shown_whole_as_it_was_left(self):
        path = f"{CWD}/training-log.md"
        new = "## Caleb\n\n### Session five\n\nA pass.\n"
        by_tool = came(4, "updated", filePath=path, oldString="## Caleb\n", newString=new, originalFile=LOG)
        for answer in (by_tool, came(4, "updated")):
            text = long_run(use(4, "Edit", file_path=path, old_string="## Caleb\n", new_string=new), answer)
            changed = self.record(text).split("# The files the coach changed")[1]
            self.assertIn(LOG.replace("## Caleb\n", new).strip(), changed)
        text = long_run(use(4, "Write", file_path=path, content="A new log."), came(4, "written"))
        self.assertIn("A new log.", self.record(text).split("# The files the coach changed")[1])

    def test_a_change_that_failed_changes_nothing_and_says_so(self):
        text = long_run(use(4, "Edit", file_path=f"{CWD}/training-log.md", old_string="x", new_string="y"),
                        came(4, "String to replace not found", error=True))
        self.assertIn("failed: String to replace not found", self.record(text))
        self.assertIn("the coach changed no file", self.record(text))

    def test_a_change_that_cant_be_followed_is_not_guessed_at(self):
        text = long_run(use(4, "Edit", file_path=f"{CWD}/training-log.md", old_string="not there", new_string="y"),
                        came(4, "updated"))
        with self.assertRaises(run_tests.CannotShow):
            self.record(text)

    def test_a_card_saved_through_a_shell_is_never_called_unchanged(self):
        saved = (use(4, "Bash", command="echo 'A pass.' >> training-log.md"), came(4, ""))
        for tools in ({}, {"tools": ["Read", "Bash"]}):
            with self.assertRaisesRegex(run_tests.CannotShow, "used Bash"):
                self.record(trace({"type": "system", **tools}, *saved, says(REPLY), ends()))

    def test_a_call_to_a_tool_he_was_not_offered_changed_nothing(self):
        text = trace({"type": "system", "tools": ["Read"]}, use(4, "Bash", command="ls"),
                     came(4, "No such tool available: Bash", error=True), says(REPLY), ends())
        self.assertIn("failed: No such tool available", self.record(text))
        self.assertIn("the coach changed no file", self.record(text))

    def test_each_reading_is_listed_by_name_before_the_words_that_followed_it(self):
        shown = self.record(long_run())
        bank = shown.index("skills/apologetics-boot-camp/sops/islam/20-response-bank-islam.md")
        self.assertLess(bank, shown.index("Spoke: words 1"))

    def test_every_word_he_heard_is_shown_and_nothing_he_did_not(self):
        helper = event("assistant", {"type": "text", "text": "A HELPER'S NOTE"}, parent_tool_use_id="t9")
        shown = self.record(long_run(says("One moment, Caleb."), helper, reply="A line\u2028and another."))
        self.assertIn("One moment, Caleb.", shown)
        self.assertIn("A line\u2028and another.", shown)
        self.assertNotIn("A HELPER'S NOTE", shown)
        self.assertNotIn("A SECRET THOUGHT", shown)

    def test_every_conversation_test_can_be_shown_whole(self):
        tests = run_tests.coverage.tests("HEAD")
        self.assertGreaterEqual(len(tests), 45)
        for test in tests:
            prompt, files = run_tests.given(run_tests.coverage.ROOT, test)
            shown = run_tests.judge_record(run_tests.coverage.ROOT, test, long_run())
            for whole in (prompt, *files.values()):
                self.assertIn(whole.strip(), shown, test)


if __name__ == "__main__":
    unittest.main()
