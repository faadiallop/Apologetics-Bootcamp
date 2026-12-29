"""Blueprint #391, C27 to C29: the release's workflows give the run its one name. Their steps are run with stand-ins.
Run: python3 -m unittest discover -s measure -p 'test_*.py'"""
import json
import os
import subprocess
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from test_keep_every_pass import job  # noqa: E402
from test_release import block, dispatch_default, evaluate, value, workflow  # noqa: E402
from test_site_release import HAIKU, Repo, setting  # noqa: E402

GH = """#!/bin/sh
case "$*" in
  *"issue create"*) for a in "$@"; do if [ -f "$a" ]; then cat "$a" >> "$STAND_IN/issue"; fi; done; echo https://x/1 ;;
  *--jq*) ;;
  *labels=mason-digest*) cat "$STAND_IN/digests" ;;
  *) echo "[]" ;;
esac
"""


def script(text, after):
    """The bash of the `run: |` block that follows `after` in a workflow's text, as GitHub runs it."""
    lines = text[text.index(after):].split("run: |\n", 1)[1].splitlines()
    indent = len(lines[0]) - len(lines[0].lstrip())
    body = []
    for line in lines:
        if line.strip() and not line.startswith(" " * indent):
            break
        body.append(line[indent:])
    return "\n".join(body)


class Steps(Repo):
    def run_step(self, body, **env):
        """(exit code, the step's outputs, its summary), run in the repo with stand-ins for gh and python3."""
        bin_dir = os.path.join(self.dir, "bin")
        os.makedirs(bin_dir, exist_ok=True)
        with open(os.path.join(bin_dir, "gh"), "w", encoding="utf-8") as f:
            f.write(GH)
        os.chmod(os.path.join(bin_dir, "gh"), 0o755)
        out, summary = os.path.join(self.dir, "out"), os.path.join(self.dir, "summary")
        for path in (out, summary):
            open(path, "w").close()
        done = subprocess.run(["bash", "-e", "-c", body], cwd=self.repo, capture_output=True, encoding="utf-8",
                              env={**os.environ, "PATH": bin_dir + os.pathsep + os.environ["PATH"], "STAND_IN": self.dir,
                                   "GITHUB_OUTPUT": out, "GITHUB_STEP_SUMMARY": summary,
                                   "GITHUB_REPOSITORY": "o/r", "FAILED_LABEL": "release-failed", **env})
        with open(out, encoding="utf-8") as f:
            outputs = dict(line.split("=", 1) for line in f.read().splitlines())
        with open(summary, encoding="utf-8") as f:
            return done.returncode, outputs, f.read() + done.stderr


class TheFirstStep(Steps):
    def look(self, coaches, typed=""):
        with open(os.path.join(HERE, "..", ".github", "workflows", "mason-digest.yml"), encoding="utf-8") as f:
            self.write(".github/workflows/mason-digest.yml", f.read())
        self.commit(setting())
        self.git("remote", "add", "origin", self.repo)
        self.git("checkout", "-q", "-b", "next")
        head = self.commit(coaches)
        # The owner has been shown what this release would bring, the setting among it.
        with open(os.path.join(self.dir, "digests"), "w", encoding="utf-8") as f:
            json.dump([{"number": 1, "user": {"login": "github-actions[bot]"},
                        "body": f"<!-- shown-before-release {head} -->"}], f)
        return self.run_step(script(job("look"), "- id: look"), TYPED=typed)

    def test_c27_the_first_step_gives_the_run_the_settings_name(self):
        code, out, said = self.look(setting(HAIKU))
        self.assertEqual((code, out.get("coach"), out.get("prepare")), (0, "site", "true"), said)

    def test_c27_a_typed_coach_that_does_not_agree_ends_it_well_with_the_reason_and_nothing_prepared(self):
        code, out, said = self.look(setting(HAIKU), "sonnet")
        self.assertEqual((code, out.get("prepare")), (0, None), said)
        self.assertIn("`sonnet` was typed", said)

    def test_c29_a_setting_that_cannot_be_read_fails_it_and_the_issue_says_why(self):
        code, out, said = self.look("{not json")
        self.assertNotEqual(code, 0, said)
        self.assertEqual((out.get("why"), out.get("prepare")), ("setting", None), said)
        self.assertIn("site/coach.json is not JSON", said)
        code, _, said = self.run_step(script(job("report"), "- env:"), LOOK="failure", CHECKS="skipped", GATE="skipped",
                                      PUBLISH="skipped", WHY=out["why"], REASON=out.get("reason", ""), MOVED="", SHA="",
                                      BASE="", RUN_URL="u")
        self.assertEqual(code, 0, said)
        with open(os.path.join(self.dir, "issue"), encoding="utf-8") as f:
            self.assertIn("site/coach.json is not JSON", f.read())

    def test_c27_the_form_is_empty_and_the_report_is_given_the_reason(self):
        self.assertEqual(dispatch_default(workflow("release.yml"), "coaches"), "")
        self.assertIn("TYPED: ${{ inputs.coaches }}", job("look"))
        self.assertIn("REASON: ${{ needs.look.outputs.reason }}", job("report"))
        for name in ("coach", "reason"):
            self.assertIn(f"{name}: ${{{{ steps.look.outputs.{name} }}}}", job("look"))


class WhereTheNameGoes(Steps):
    def passed(self, name, typed=""):
        """The coaches that the release gives the measure, the choosing and the asking again."""
        given = []
        for head, after in (("measure", "with:"), ("confirm", "with:")):
            expr = value(block(block(workflow("release.yml"), f"{head}:", 2), after, 4), "coaches")
            expr = (expr or "''").replace("needs.look.outputs.coach", repr(name))
            given.append(evaluate(expr, "workflow_dispatch", {"coaches": typed}))
        expr = value(job("prior"), "COACHES").replace("needs.look.outputs.coach", repr(name))
        return given + [evaluate(expr, "workflow_dispatch", {"coaches": typed})]

    def test_c27_an_empty_box_means_the_settings_name_everywhere(self):
        for name in ("sonnet", "site"):
            self.assertEqual(self.passed(name), [name] * 3, name)
        self.assertEqual(self.passed("sonnet", "sonnet,sonnet"), ["sonnet,sonnet"] * 3)

    def test_c28_the_choosing_counts_earlier_passes_for_site_too(self):
        self.assertIn('[ "$COACHES" = "sonnet" ] || [ "$COACHES" = "site" ]', job("prior"))

    def asked_again(self, coaches):
        """The command the measure's run again gives python3, and whether it installs the site's packages."""
        confirm = block(workflow("measure.yml"), "confirm:", 2)
        body = script(confirm, "- name: Run again")
        stubs = 'python3() { echo "$@" > "$STAND_IN/asked"; }\nnpm() { :; }\njq() { echo 1; }\n'
        code, _, said = self.run_step(stubs + body, CAP="30", REV="r", TESTS="t", COACHES=coaches,
                                      CLAUDE_CODE_OAUTH_TOKEN="stand-in")
        self.assertEqual(code, 0, said)
        with open(os.path.join(self.dir, "asked"), encoding="utf-8") as f:
            return f.read().split()

    def test_c27_a_failed_test_is_asked_again_of_the_same_coach(self):
        asked = self.asked_again("site")
        self.assertEqual(asked[:2], ["measure/ask_tests.py", "screen"])
        self.assertEqual(asked[asked.index("--coaches") + 1], "site")
        confirm = block(workflow("measure.yml"), "confirm:", 2)
        self.assertIn("npm ci", confirm)
        self.assertIn("node scripts/fetch-rules.mjs", confirm)
        self.assertIn("COACHES: ${{ inputs.coaches || 'sonnet' }}", confirm)

    def test_c26_on_sonnet_it_is_asked_again_as_today(self):
        asked = self.asked_again("sonnet")
        self.assertEqual(asked[:2], ["measure/run_tests.py", "screen"])
        self.assertNotIn("--coaches", asked)


if __name__ == "__main__":
    unittest.main()
