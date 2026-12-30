"""Ticket #273 (blueprint #270): which engine the measure workflow's runs choose.

Each run step of .github/workflows/measure.yml is run here as GitHub would run it, with both the
subscription token and an API key among its secrets, but with every program it calls (python3, pip,
npm, git, tar, cp) replaced by a stub that only records how it was called. Nothing is sent.

Run: python3 -m unittest discover -s measure -p 'test_*.py'
"""
import os
import re
import shutil
import subprocess
import tempfile
import textwrap
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
MEASURE_YML = os.path.join(HERE, "..", ".github", "workflows", "measure.yml")

SECRETS = {"ANTHROPIC_API_KEY": "api-key", "CLAUDE_CODE_OAUTH_TOKEN": "plan-token",
           "SITE_TEST_ANTHROPIC_API_KEY": "site-key"}
STUBS = ("python3", "pip", "npm", "git", "tar", "cp")


def workflow():
    with open(MEASURE_YML, encoding="utf-8") as f:
        return f.read()


def job(text, name):
    """The lines of job `name`, up to the next job."""
    lines = text.splitlines()
    start = lines.index(f"  {name}:")
    out = []
    for line in lines[start + 1:]:
        if line.strip() and not line.startswith("    ") and not line.lstrip().startswith("#"):
            break
        out.append(line)
    return out


def job_if(lines):
    return next(l.split("if:", 1)[1].strip() for l in lines if l.startswith("    if:"))


def step(lines, name):
    """(env, script) of the step named `name` in a job's lines."""
    start = next(i for i, l in enumerate(lines) if l.strip() == f"- name: {name}")
    body = []
    for line in lines[start + 1:]:
        if line.strip().startswith("- ") and len(line) - len(line.lstrip()) <= 6:
            break
        body.append(line)
    script, where = [], None
    for line in body:
        indent = len(line) - len(line.lstrip())
        if indent == 8:
            where = line.strip().rstrip(":").split(":")[0]
            continue
        if where == "run":
            script.append(line)
    return env_block(body, 8), textwrap.dedent("\n".join(script))


def env_block(lines, indent):
    """The `env:` mapping written at `indent` among `lines` (the workflow's at 0, a job's at 4, a
    step's at 8), as {name: expression}; {} if there is none."""
    head = " " * indent + "env:"
    env, inside = {}, False
    for line in lines:
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        depth = len(line) - len(line.lstrip())
        if depth == indent and line.startswith(head):
            assert line.rstrip() == head, f"this test reads only a block env:, not {line.strip()!r}"
            inside = True
        elif depth <= indent:
            inside = False
        elif inside and depth == indent + 2:
            key, value = line.strip().split(":", 1)
            env[key] = value.strip()
    return env


def evaluate(expr, event, inputs):
    """A GitHub expression of the kinds this workflow uses, read as GitHub reads it: && and || give
    back one of their operands, a secret or input not given is null, and null renders as ''."""
    return re.sub(r"\$\{\{(.*?)\}\}", lambda m: one(m.group(1), event, inputs), expr.strip())


def one(e, event, inputs):
    e = re.sub(r"secrets\.(\w+)", lambda m: f"S.get({m.group(1)!r})", e)
    e = re.sub(r"inputs\.([\w-]+)", lambda m: f"I.get({m.group(1)!r})", e)
    e = re.sub(r"needs\.[\w-]+\.result", "'success'", e).replace("cancelled()", "False")
    e = e.replace("github.event_name", "E")
    e = re.sub(r"\b(?:github|steps)\.[\w.-]+", "'x'", e)
    e = e.replace("&&", " and ").replace("||", " or ")
    e = re.sub(r"!(?!=)", " not ", e)
    value = eval(e, {"__builtins__": {}}, {"E": event, "I": inputs, "S": SECRETS})  # noqa: S307 (our own workflow)
    return "" if value is None else str(value)


def run_step(job_name, step_name, event, inputs):
    """The calls the step makes, as [(program, args, ANTHROPIC_API_KEY, CLAUDE_CODE_OAUTH_TOKEN)]."""
    text = workflow()
    lines = job(text, job_name)
    assert one(job_if(lines).strip("${} "), event, inputs) not in ("", "False"), \
        f"the {job_name} job does not run for this event"
    step_env, script = step(lines, step_name)
    # As GitHub builds a step's environment: the workflow's env:, then the job's, then the step's own,
    # each later one overriding.
    env = {**env_block(text.splitlines(), 0), **env_block(lines, 4), **step_env}
    with tempfile.TemporaryDirectory() as d:
        bin_dir, log = os.path.join(d, "bin"), os.path.join(d, "calls.log")
        os.mkdir(bin_dir)
        for name in STUBS:
            with open(os.path.join(bin_dir, name), "w", encoding="utf-8") as f:
                f.write(f'#!/bin/sh\nprintf "%s\\t%s\\t%s\\t%s\\n" {name} "$*" '
                        f'"${{ANTHROPIC_API_KEY-}}" "${{CLAUDE_CODE_OAUTH_TOKEN-}}" >> "{log}"\n')
            os.chmod(os.path.join(bin_dir, name), 0o755)
        bash = shutil.which("bash")
        runner = {"PATH": bin_dir + os.pathsep + os.environ["PATH"], "HOME": d, "RUNNER_TEMP": d,
                  "GITHUB_STEP_SUMMARY": os.path.join(d, "summary.md")}
        runner.update({k: evaluate(v, event, inputs) for k, v in env.items()})
        subprocess.run([bash, "-e", "-c", script], cwd=d, env=runner, check=True, capture_output=True)
        if not os.path.exists(log):
            return []
        with open(log, encoding="utf-8") as f:
            return [tuple(l.rstrip("\n").split("\t")) for l in f]


def the_tests(calls):
    runs = [c for c in calls if c[0] == "python3" and "measure/run_tests.py" in c[1]]
    assert len(runs) == 1, calls
    return runs[0]


SHA = "0123456789abcdef0123456789abcdef01234567"
# What the release passes to measure.yml (release.yml's jobs measure and confirm), with the
# workflow_call defaults filled in. A called workflow sees its caller's event: the release is
# started by hand.
RELEASE_MEASURE = {"ref": SHA, "cap": "220", "coaches": "sonnet", "confirm": ""}
RELEASE_RERUN = {"ref": SHA, "cap": "30", "coaches": "sonnet", "confirm": "closes-when-he-crosses-early"}


class NoPullRequestRunsTheTests(unittest.TestCase):
    """Idea #243 (the owner's decision, Dec 14, 2026): a pull request runs no conversation test, since
    the release's full measure judges every change before trainees hear it."""

    def test_the_measure_does_not_run_on_a_pull_request(self):
        text = workflow()
        self.assertNotRegex(text, r"(?m)^  pull_request(_target)?:", "the measure runs on pull requests")
        self.assertNotRegex(text, r"(?m)^  screen:", "the pull-request screen job is still there")


class TheTestsRunThroughClaudeCode(unittest.TestCase):
    """C8: with both the subscription token and an API key present, a release's measure and its rerun
    each run the tests through Claude Code, on the owner's plan: Claude Code is given no API key, since
    it would bill the key rather than the plan."""

    def assert_through_claude_code(self, calls):
        program, args, api_key, token = the_tests(calls)
        self.assertIn("--engine claude-code", args)
        self.assertEqual(api_key, "", "Claude Code is handed the API key, so it would not run on the plan")
        self.assertEqual(token, "plan-token")

    def test_c8_a_releases_measure_runs_the_tests_through_claude_code(self):
        self.assert_through_claude_code(run_step("full", "Full run", "workflow_dispatch", RELEASE_MEASURE))

    def test_c8_a_releases_rerun_runs_the_tests_through_claude_code(self):
        self.assert_through_claude_code(run_step("confirm", "Run again", "workflow_dispatch", RELEASE_RERUN))

    def test_c8_a_full_run_by_hand_that_names_no_engine_runs_through_claude_code(self):
        inputs = {"cap": "220", "coaches": "sonnet", "tests": "", "engine": ""}
        self.assert_through_claude_code(run_step("full", "Full run", "workflow_dispatch", inputs))

    def test_the_api_way_stays_for_a_run_by_hand_that_asks_for_it(self):
        inputs = {"cap": "220", "coaches": "sonnet", "tests": "", "engine": "api"}
        program, args, api_key, token = the_tests(run_step("full", "Full run", "workflow_dispatch", inputs))
        self.assertNotIn("--engine claude-code", args)
        self.assertEqual(api_key, "api-key")


class NoTestRunsOnTheSiteKey(unittest.TestCase):
    """The owner, Dec 21, 2026: "all testing should run on my personal usage". The site round's key
    (SITE_TEST_ANTHROPIC_API_KEY) ran out of credit; no test falls back to it, even the API way by hand."""

    def test_the_api_way_without_its_own_key_does_not_take_the_site_key(self):
        inputs = {"cap": "220", "coaches": "sonnet", "tests": "", "engine": "api"}
        saved = SECRETS.pop("ANTHROPIC_API_KEY")
        try:
            calls = run_step("full", "Full run", "workflow_dispatch", inputs)
        finally:
            SECRETS["ANTHROPIC_API_KEY"] = saved
        self.assertFalse([c for c in calls if "site-key" in c[2]], calls)
        self.assertFalse([c for c in calls if c[0] == "python3" and "measure/run_tests.py" in c[1]], calls)

    def test_no_workflow_hands_a_test_the_site_key(self):
        root = os.path.join(HERE, "..", ".github", "workflows")
        for name in sorted(os.listdir(root)):
            with open(os.path.join(root, name), encoding="utf-8") as f:
                self.assertNotIn("secrets.SITE_TEST_ANTHROPIC_API_KEY", f.read(), name)


if __name__ == "__main__":
    unittest.main()
