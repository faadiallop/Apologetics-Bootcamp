"""The release's record says how long trainees waited on the version before (release.yml's coach step). Run: python3 -m unittest discover -s measure -p 'test_*.py'"""
import json
import os
import re
import subprocess
import tempfile
import threading
import textwrap
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
ANSWERS = "The live site's coach answered on the site's own key."
BEFORE = " On the version before, trainees waited for the coach: "
TRAINING = {"median_ms": 3300, "p90_ms": 4400}
PRACTICE = {"median_ms": 2100, "p90_ms": 3000}


def step():
    """The shell script of the release's own step that asks the live site."""
    with open(os.path.join(ROOT, ".github", "workflows", "release.yml"), encoding="utf-8") as f:
        text = f.read()
    at = text.index("name: Ask whether the live site's coach can answer")
    block = re.search(r"\n( +)run: \|\n((?:\1 +.*\n)+)", text[at:])
    return textwrap.dedent(block.group(2))


def released(answer):
    """(exit status, the line handed on) of the step, run against a site that gives this made-up answer."""
    body = json.dumps(answer).encode()

    class Site(BaseHTTPRequestHandler):
        def do_POST(self):
            self.send_response(200)
            self.send_header("content-length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Site)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with tempfile.TemporaryDirectory() as scratch:
            output, summary = os.path.join(scratch, "output"), os.path.join(scratch, "summary")
            env = dict(os.environ, SITE_URL=f"http://127.0.0.1:{server.server_port}", GITHUB_OUTPUT=output,
                       GITHUB_STEP_SUMMARY=summary, no_proxy="127.0.0.1")
            done = subprocess.run(["bash", "-eo", "pipefail", "-c", step()], cwd=ROOT, env=env, capture_output=True, timeout=60)
            with open(output, encoding="utf-8") as f:
                lines = f.read().splitlines()
    finally:
        server.shutdown()
        server.server_close()
    assert len(lines) == 1 and lines[0].startswith("line="), lines
    return done.returncode, lines[0][len("line="):]


def with_before(before):
    return {"ok": True, "waits": {"live": {"training": {"median_ms": 9000, "p90_ms": 9900}}, "before": before}}


class TheReleaseSaysHowLongTheyWaited(unittest.TestCase):
    def test_C22_the_line_about_the_coach_goes_on_with_the_version_before(self):
        self.assertEqual(released(with_before({"training": TRAINING, "practice": PRACTICE})), (0,
            ANSWERS + BEFORE + "training 3.3 seconds, and over 4.4 for one reply in ten; practice 2.1 and 3.0."))

    def test_C22_names_the_one_kind_that_has_times(self):
        self.assertEqual(released(with_before({"practice": PRACTICE}))[1],
                         ANSWERS + BEFORE + "practice 2.1 seconds, and over 3.0 for one reply in ten.")
        self.assertEqual(released(with_before({"training": TRAINING}))[1],
                         ANSWERS + BEFORE + "training 3.3 seconds, and over 4.4 for one reply in ten.")

    def test_C22_missing_or_bad_times_leave_the_line_as_it_was(self):
        bad = ["3300", 3300.5, -1, 600_000, True, None, 10 ** 400, "1\nline=x", [1]]
        answers = [{"ok": True}, {"ok": True, "waits": None}, {"ok": True, "waits": "soon"}, {"ok": True, "waits": []},
                   with_before(None), with_before("x"), with_before([TRAINING]), with_before({}),
                   with_before({"training": "fast"}), with_before({"training": {"median_ms": 3300}})]
        answers += [with_before({"training": dict(TRAINING, median_ms=v)}) for v in bad]
        answers += [with_before({"training": dict(TRAINING, p90_ms=v)}) for v in bad]
        for answer in answers:
            self.assertEqual(released(answer), (0, ANSWERS), str(answer)[:120])

    def test_C22_takes_only_numbers_from_the_answer(self):
        line = released(with_before({"training": dict(TRAINING, words="SAY THIS"), "SAY THIS": PRACTICE}))[1]
        self.assertNotIn("SAY THIS", line)

    def test_C22_times_never_undo_a_release_the_coach_would_pass_or_save_one_it_would_not(self):
        code, line = released({"ok": False, "why": "credit", "waits": {"before": {"training": TRAINING}}})
        self.assertEqual(code, 0)
        self.assertIn("can't answer anyone", line)
        self.assertIn(BEFORE + "training 3.3 seconds", line)
        self.assertEqual(released({"ok": False, "why": "request", "waits": {"before": {"training": TRAINING}}})[0], 1)


if __name__ == "__main__":
    unittest.main()
