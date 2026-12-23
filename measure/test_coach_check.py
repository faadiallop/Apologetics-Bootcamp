"""The release asks the live site whether its coach can answer (release.py coach). Run: python3 -m unittest discover -s measure -p 'test_*.py'"""
import os
import re
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import release  # noqa: E402

OK = {"ok": True}


def down(why):
    return {"ok": False, "why": why}


class CoachOnTheLiveSite(unittest.TestCase):
    def ask(self, *answers):
        left, waits = list(answers), []
        go, line = release.coach_on("https://site.test", lambda url: left.pop(0), waits.append, tries=len(answers))
        return go, line, len(waits)

    def test_goes_at_once_when_the_coach_answers(self):
        self.assertEqual(self.ask(OK, None)[::2], (True, 0))

    def test_a_request_anthropic_refuses_undoes_the_deploy(self):
        go, line, waits = self.ask(down("request"), OK)
        self.assertEqual((go, waits), (False, 0))
        self.assertIn("could not accept", line)

    def test_an_account_or_key_goes_with_a_line_saying_what_to_do(self):
        for why, word in (("credit", "add credit"), ("limit", "spending limit"), ("key", "key")):
            go, line, _ = self.ask(down(why))
            self.assertTrue(go, why)
            self.assertIn("can't answer anyone", line)
            self.assertIn(word, line)

    def test_a_busy_service_is_asked_again_and_lets_it_go_in_the_end(self):
        self.assertEqual(self.ask(down("busy"), OK)[::2], (True, 1))
        go, line, _ = self.ask(down("busy"), down("busy"))
        self.assertTrue(go)
        self.assertIn("could not be settled", line)

    def test_a_site_that_never_answers_undoes_the_deploy(self):
        self.assertFalse(self.ask(None, None)[0])

    def test_a_reason_it_does_not_know_undoes_the_deploy(self):
        self.assertFalse(self.ask(down("site"))[0])

    def test_no_line_breaks_a_step_output(self):
        for answer in (OK, None, down("request"), *(down(w) for w in release.COACH_TROUBLE)):
            self.assertNotIn("\n", release.coach(answer)[1])

    def test_it_knows_every_reason_the_site_gives(self):
        with open(os.path.join(HERE, "..", "site", "src", "coach-down.ts"), encoding="utf-8") as f:
            whys = set(re.findall(r'"(\w+)"', re.search(r"export type Why = (.*);", f.read()).group(1)))
        self.assertEqual(whys, set(release.COACH_TROUBLE) | {"request", "site"})


class BothDeploysAsk(unittest.TestCase):
    def test_after_the_page_and_before_the_rollback(self):
        for name in ("release.yml", "deploy.yml"):
            with open(os.path.join(HERE, "..", ".github", "workflows", name), encoding="utf-8") as f:
                t = f.read()
            at = [t.index("name: Check the live site"), t.index('release.py coach "$SITE_URL"'), t.index("name: Put the site back")]
            self.assertEqual(at, sorted(at), name)


if __name__ == "__main__":
    unittest.main()
