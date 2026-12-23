#!/usr/bin/env python3
"""Run the conversation tests through the Claude API, cheaply (PLAN.md, section 4).

Each test is sent straight to the API, as the site's coach is (site/src/anthropic.ts):
the skill and the group's materials as a cached system prompt, then the test's prompt
and files. Where the coach would save a card, it returns the whole new training log.
Sonnet then grades each statement. Both steps go through the Batch API at half price.

  python3 measure/run_tests.py run    --rev REV [--tests a,b] [--coaches sonnet] --out F --cap USD
                                      (a coach may name its effort, as in haiku:medium; without one, the site's;
                                      sonnet may also be run with up-front thinking off, as in sonnet:between_tools)
  python3 measure/run_tests.py screen --rev REV --baseline F [--tests a,b] --out F --cap USD
  python3 measure/run_tests.py show   F
  python3 measure/run_tests.py verdict F

`verdict` reads a saved run and exits 1 if any statement does not pass or any run did not finish, so
a workflow can end red on a failing measure.
`run` is the full measure of rule 7 (by default one run, Sonnet; --coaches sonnet,sonnet runs it twice).
`screen` runs each test once more with Sonnet and compares it with a stored run: at a release, the
statements that failed, as passing, so that what fails there is what failed twice (the owner, Dec 21,
2026; before it, a test that came out differently ran twice more, on Sonnet and then Opus).
Every command takes --dry-run, which prints the requests' most possible cost (with
--engine claude-code, an estimate from the costs a stored run recorded) and sends nothing.
Before sending, the most possible cost is checked against --cap, since a batch cannot be
stopped partway. Needs ANTHROPIC_API_KEY and the anthropic package.

This run does not test fetching from GitHub or saving with tools; a release still runs
the measure as its README describes, for that.

Either way the coach has the thought-and-word rules, as a live coach has them: the API way
gives their index in the system prompt, as the site does; the Claude Code way installs the
whole rules skill beside the boot camp skill. Both take them from foundations' main as it
stands when the run starts, and the saved run names that commit ("rules").

With --engine claude-code, the tests run through Claude Code's own runner
(`claude plugin eval`) instead, on whatever Claude credential the machine has: in CI,
the author's subscription token. The coach then reads and writes the test's files with
tools, as in a real session. The runner makes only the free checks (regex graders); each statement
a model judges is graded once by Sonnet, here, from the whole conversation in the run's trace
(see judge_record), since the runner would grade it three times (see JUDGE_MODEL). It costs more of the plan's usage than the API way costs in money, and
the Batch API is not used.
--root names the plugin to test (by default, this repo); the run tests a copy of its
.claude-plugin/, skills/ and measure/evals/ with the rules skill added. The runner checks its --max-cost-usd ceiling
only before a run starts, so it is given the cap less the dearest run (COACH_RUN_MOST_USD), and the judge
asks a vote only while the dearest vote still fits: the cap is never passed, and the runs or votes past it are
not done. Each run not done is kept as a row marked "not run", and a statement judged on
fewer runs than its test was given comes out "incomplete", never pass or fail.
"""
import argparse
import atexit
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import coverage  # noqa: E402

MODELS = {"sonnet": "claude-sonnet-5-5", "opus": "claude-opus-5-5", "haiku": "claude-haiku-5-5"}
GRADER = MODELS["sonnet"]  # whichever model coached
with open(os.path.join(HERE, "prices.json"), encoding="utf-8") as prices_file:
    PRICES = json.load(prices_file)["models"]
BATCH = 0.5
ESTIMATE_CHARS_PER_TOKEN_LOW = 3.0
COACH_MAX_TOKENS = 6000
GRADER_MAX_TOKENS = 3000
COACH_EFFORT = "low"
EFFORTS = ("low", "medium", "high", "xhigh", "max")
THINKING = ("between_tools",)
GRADER_EFFORT = "high"

CLAUDE_CODE_RUN_ESTIMATE_USD = 6.0
# The cap holds before each step: a coach's run starts only with room left for the dearest run, and a vote of
# the judge only with room for the dearest vote, so a run never passes its cap (Dec 23, 2026: a run capped at
# $1.20 spent $1.2054, since it checked only that the cap was not yet reached).
COACH_RUN_MOST_USD = 0.60  # the dearest run of one test kept on Dec 23 cost $0.47
JUDGE_VOTE_MOST_USD = 0.06  # a vote with its reason cost about $0.022 on Dec 23

HARNESS = (
    "This is a test, and you have no tools. The files the trainee names are given below, in full. "
    "Answer as the coach would, exactly as you would say it aloud. Where the skill has you save or update "
    "his card, end your reply with the whole new contents of training-log.md between the lines "
    "<training-log> and </training-log>; say nothing after them.")

EVERY_TURN_API_ONLY = "measure/every-turn"

GRADER_SYSTEM = (
    "You grade one answer from a coach in a test of a training skill. You are given what the trainee "
    "asked, the files the coach was given, the coach's answer as it would be spoken, and the training log "
    "the coach left behind, if any. Judge each statement on its own, strictly and by its words: it passes "
    "only if the answer plainly does what it says. Give a reason of one or two sentences, quoting the "
    "answer where it helps.")


def file_block(name, text):
    return f'\n\n<file name="{name}">\n{text.strip()}\n</file>'


def strip_front(text):
    return re.sub(r"\A---\n.*?\n---\n", "", text, flags=re.S).strip()


def test_group(name, rev):
    """The one group a test's conversation is with, or None."""
    text = coverage.test_text(name, rev)
    counts = {g: len(re.findall(p, text, re.I)) for g, (p, _, _) in coverage.GROUPS.items()}
    best = max(counts, key=counts.get)
    return best if counts[best] else None


def coach_system(rev, group):
    """Two cached parts, as the site builds them: what every group shares, then the group's own."""
    sops = coverage.SOPS
    shared = ("You are the coach of the apologetics boot camp. The skill and its materials follow; "
              "follow the skill." +
              file_block("SKILL.md", coverage.read(coverage.SKILL_MD, rev)) +
              file_block("thought-and-word-rules/SKILL.md", coverage.rules_index()) +
              "".join(file_block("sops/" + f, coverage.read(sops + f, rev))
                      for f in ("00-overview-and-template.md", "01-methodology-questioning-them-to-death.md",
                                "20-response-bank.md", "21-training-plans.md")))
    parts = [{"type": "text", "text": shared, "cache_control": {"type": "ephemeral"}}]
    if group:
        _, name, number = coverage.GROUPS[group]
        fixed = coverage.read(f"{coverage.group_folder(group)}fixed-pieces.md", rev)
        own = (f"The trainee's group is {name}. Its materials follow." +
               "".join(file_block(f"sops/{group}/" + f, coverage.read(coverage.group_folder(group) + f, rev))
                       for f in (f"{number}-{group}.md", f"20-response-bank-{group}.md",
                                 f"21-training-plans-{group}.md")))
        own += (file_block(f"sops/{group}/fixed-pieces.md", fixed) if re.search(r"^Status: approved\s*$", fixed, re.M)
                else "\n\nThis group has no approved fixed pieces, so compose those parts yourself.")
        parts.append({"type": "text", "text": own, "cache_control": {"type": "ephemeral"}})
    return parts


def test_files(name, rev):
    """{file name: text} for the files a test places beside the coach."""
    base = f"{coverage.EVALS}/{name}/files/"
    paths = coverage.git("ls-tree", "-r", "--name-only", rev, base).split()
    return {p[len(base):]: coverage.read(p, rev) for p in paths}


def asked(name, rev):
    """What the trainee asks in a test, and the files placed beside the coach, as blocks."""
    prompt = strip_front(coverage.read(f"{coverage.EVALS}/{name}/prompt.md", rev))
    files = "".join(file_block(n, t) for n, t in test_files(name, rev).items())
    return prompt, files


def coach_user(name, rev):
    prompt, files = asked(name, rev)
    return f"{HARNESS}\n\n{prompt}{files}"


def front(text):
    """The simple frontmatter of a grader file, as {key: value}, with quotes taken off a value."""
    m = re.match(r"\A---\n(.*?)\n---\n", text, re.S)
    out = {}
    for line in (m.group(1).splitlines() if m else []):
        key, sep, value = line.partition(":")
        if sep and not line.startswith((" ", "#")):
            value = value.strip()
            if len(value) >= 2 and value[0] == value[-1] and value[0] in "'\"":
                value = value[1:-1]
            out[key.strip()] = value
    return out


def judged(text):
    """True when a grader file is a statement a model judges, not a free check."""
    return front(text).get("type", "llm") == "llm"


def statements(name, rev):
    """A test's own statements that a model judges, then those every test is graded on (EVERY_TURN_API_ONLY).
    The free checks (regex graders) are left out: free_checks() has them."""
    out = {}
    for base, prefix in ((f"{coverage.EVALS}/{name}/graders/", ""), (EVERY_TURN_API_ONLY + "/", "every-turn-")):
        paths = sorted(coverage.git("ls-tree", "-r", "--name-only", rev, base).split())
        for p in paths:
            if p.endswith(".md"):
                text = coverage.read(p, rev)
                if judged(text):
                    out[prefix + os.path.splitext(p[len(base):])[0]] = strip_front(text)
    return out


def free_checks(name, rev):
    """{statement: frontmatter} for a test's regex graders: checks a script makes, with no model."""
    base = f"{coverage.EVALS}/{name}/graders/"
    out = {}
    for p in sorted(coverage.git("ls-tree", "-r", "--name-only", rev, base).split()):
        if p.endswith(".md"):
            spec = front(coverage.read(p, rev))
            if spec.get("type") == "regex":
                out[os.path.splitext(p[len(base):])[0]] = spec
    return out


def regex_passes(spec, text):
    """Whether a regex grader passes on text, as Claude Code's runner decides it. Its patterns are kept to
    what JavaScript and Python read alike; of the JavaScript flags, i, m and s carry over."""
    flags = 0
    for letter, flag in (("i", re.I), ("m", re.M), ("s", re.S)):
        if letter in spec.get("flags", ""):
            flags |= flag
    found = re.search(spec["pattern"], text, flags) is not None
    match = spec.get("match", "contains")
    if match == "contains":
        return found
    if match == "not_contains":
        return not found
    raise ValueError(f"match {match!r} is not checked here")


def coach_parts(coach):
    """A coach is a model's short name, with an effort and a thinking setting if wanted:
    "sonnet", "haiku:medium", "sonnet:between_tools", "sonnet:low:between_tools"."""
    model, *rest = coach.split(":")
    effort = thinking = None
    for part in rest:
        if part in EFFORTS and effort is None:
            effort = part
        elif part in THINKING and thinking is None:
            thinking = part
        else:
            model = None
    effort = effort or COACH_EFFORT
    # Up-front thinking off is Sonnet 5.5's own setting, and only at high effort or below.
    if model not in MODELS or (thinking and (model != "sonnet" or effort in ("xhigh", "max"))):
        sys.exit(f"unknown coach {coach!r}: use {', '.join(MODELS)}, with an effort if wanted, as in haiku:medium"
                 ", and for sonnet up-front thinking off if wanted, as in sonnet:between_tools")
    return model, effort, thinking


def coach_spec(coach):
    """The coach's model and effort."""
    return coach_parts(coach)[:2]


def coach_request(cid, name, rev, coach):
    model, effort, thinking = coach_parts(coach)
    return {"custom_id": cid, "params": {
        "model": MODELS[model], "max_tokens": COACH_MAX_TOKENS,
        "output_config": {"effort": effort},
        **({"thinking": {"type": thinking}} if thinking else {}),
        "system": coach_system(rev, test_group(name, rev)),
        "messages": [{"role": "user", "content": coach_user(name, rev)}]}}


def split_reply(text):
    m = re.search(r"<training-log>\n?(.*?)\n?</training-log>", text, re.S)
    if not m:
        return text.strip(), None
    return text[:m.start()].strip(), m.group(1).strip()


def grader_request(cid, name, rev, reply, log_after):
    stmts = statements(name, rev)
    prompt, files = asked(name, rev)
    body = (f"# What the trainee asked\n\n{prompt}\n\n# The files the coach was given{files}\n\n"
            f"# The coach's answer\n\n{reply}\n\n# training-log.md after the answer\n\n"
            f"{log_after if log_after is not None else '(The coach did not change it.)'}\n\n# The statements\n\n" +
            "\n\n".join(f"{sid}: {text}" for sid, text in stmts.items()))
    schema = {"type": "object", "additionalProperties": False, "required": ["verdicts"], "properties": {
        "verdicts": {"type": "array", "items": {
            "type": "object", "additionalProperties": False, "required": ["statement", "passes", "reason"],
            "properties": {"statement": {"type": "string", "enum": list(stmts)},
                           "passes": {"type": "boolean"}, "reason": {"type": "string"}}}}}}
    return {"custom_id": cid, "params": {
        "model": GRADER, "max_tokens": GRADER_MAX_TOKENS, "output_config": {"effort": GRADER_EFFORT,
                                                                             "format": {"type": "json_schema", "schema": schema}},
        "system": GRADER_SYSTEM, "messages": [{"role": "user", "content": body}]}}


def request_chars(req):
    p = req["params"]
    system = p["system"] if isinstance(p["system"], str) else "".join(b["text"] for b in p["system"])
    return len(system) + sum(len(m["content"]) for m in p["messages"])


def most_cost(requests):
    """The most a batch can cost: every input token uncached, every output token used."""
    total = 0.0
    for r in requests:
        price = PRICES[r["params"]["model"]]
        tokens_in = request_chars(r) / ESTIMATE_CHARS_PER_TOKEN_LOW
        total += (tokens_in * price["cache_write"] + r["params"]["max_tokens"] * price["output"]) / 1e6
    return total * BATCH


def actual_cost(model, usage):
    p = PRICES[model]
    return BATCH * ((usage.get("input_tokens") or 0) * p["input"] + (usage.get("output_tokens") or 0) * p["output"]
                    + (usage.get("cache_read_input_tokens") or 0) * p["cache_read"]
                    + (usage.get("cache_creation_input_tokens") or 0) * p["cache_write"]) / 1e6


def send_batch(requests, label):
    """Send one batch, wait for it, and return {custom_id: (text, usage, model) or error}."""
    import anthropic
    client = anthropic.Anthropic()
    batch = client.messages.batches.create(requests=requests)
    print(f"{label}: batch {batch.id}, {len(requests)} requests", flush=True)
    while True:
        batch = client.messages.batches.retrieve(batch.id)
        if batch.processing_status == "ended":
            break
        time.sleep(30)
    out = {}
    for item in client.messages.batches.results(batch.id):
        if item.result.type != "succeeded":
            out[item.custom_id] = {"error": item.result.type}
            continue
        msg = item.result.message
        text = "".join(b.text for b in msg.content if b.type == "text")
        out[item.custom_id] = {"text": text, "model": msg.model, "stop": msg.stop_reason,
                               "usage": msg.usage.model_dump()}
    return out


def run(rev, plan, cap, dry_run, label):
    """plan: [(test, coach model)]. Returns [{test, coach, reply, log_after, verdicts, cost}]."""
    coach_reqs = [coach_request(f"c{i}", t, rev, m) for i, (t, m) in enumerate(plan)]
    grade_most = sum(most_cost([grader_request("g", t, rev, "x" * int(COACH_MAX_TOKENS * ESTIMATE_CHARS_PER_TOKEN_LOW), None)])
                     for t, _ in plan)
    most = most_cost(coach_reqs) + grade_most
    print(f"{label}: {len(plan)} runs; at most ${most:.2f} (the cap is ${cap:.2f})")
    if dry_run:
        return None
    if most > cap:
        sys.exit(f"{label}: refused, since it could cost more than the cap")

    coached = send_batch(coach_reqs, f"{label}, coach")
    results, grade_reqs = [], []
    for i, (test, model) in enumerate(plan):
        got = coached[f"c{i}"]
        row = {"test": test, "coach": model, "verdicts": {}, "cost": 0.0}
        if "error" in got or got["stop"] == "refusal":
            row["error"] = got.get("error") or "refusal"
        else:
            row["reply"], row["log_after"] = split_reply(got["text"])
            row["cost"] += actual_cost(got["model"], got["usage"])
            for sid, spec in free_checks(test, rev).items():
                row["verdicts"][sid] = {"passes": regex_passes(spec, row["reply"]), "reason": "free check"}
            grade_reqs.append(grader_request(f"g{i}", test, rev, row["reply"], row["log_after"]))
        results.append(row)
    graded = send_batch(grade_reqs, f"{label}, grader") if grade_reqs else {}
    for i, row in enumerate(results):
        got = graded.get(f"g{i}")
        if not got:
            continue
        if "error" in got:
            row["error"] = "grader " + got["error"]
            continue
        row["cost"] += actual_cost(got["model"], got["usage"])
        for v in json.loads(got["text"])["verdicts"]:
            row["verdicts"][v["statement"]] = {"passes": v["passes"], "reason": v["reason"]}
    return results


def keep_run(tmp, label, test, model):
    """With MEASURE_KEEP set, copy a run's whole output (the coach's replies, the report, the
    graders' reasons) into that folder, so a failing statement can be read afterwards."""
    keep = os.environ.get("MEASURE_KEEP")
    if not keep:
        return
    base = os.path.join(keep, f"{label.replace(' ', '-')}-{test}-{model}")
    dest, n = base, 1
    while os.path.exists(dest):
        n += 1
        dest = f"{base}-{n}"
    try:
        shutil.copytree(tmp, dest)
    except (shutil.Error, OSError) as e:  # a path too long for Windows, say: what was copied stays
        lost = e.args[0] if isinstance(e, shutil.Error) and e.args and isinstance(e.args[0], list) else [e]
        print(f"{label}: {len(lost)} file(s) of {test} could not be kept: {str(lost[0])[:300]}", flush=True)


def plugin_with_rules(root, dest):
    """Copy the plugin at root into dest, with the thought-and-word-rules skill installed beside
    the boot camp skill, so the coach has it among its skills as a live coach does."""
    for part in (".claude-plugin", "skills", coverage.EVALS):
        shutil.copytree(os.path.join(root, part), os.path.join(dest, part))
    shutil.copytree(coverage.rules()[1], os.path.join(dest, "skills", "thought-and-word-rules"))
    return dest


def recorded_costs(path):
    """{(test, coach model): the mean cost of one run} from a stored run's file, or {} without one."""
    if not path:
        return {}
    with open(path, encoding="utf-8") as f:
        rows = json.load(f).get("results", [])
    seen = {}
    for r in rows:
        if not r.get("error") and r.get("cost"):
            seen.setdefault((r["test"], r["coach"]), []).append(r["cost"])
    return {k: sum(v) / len(v) for k, v in seen.items()}


def estimate_claude_code(plan, cap, costs, label):
    """Print what the plan should cost through Claude Code, from recorded costs, and where the cap
    falls. A run costs the mean of that test with that coach; failing that, the most of that test
    with another coach; failing that, CLAUDE_CODE_RUN_ESTIMATE_USD."""
    by_test = {}
    for (test, _), cost in costs.items():
        by_test.setdefault(test, []).append(cost)
    total, guessed, past = 0.0, 0, []
    for test, model in plan:
        cost = costs.get((test, model))
        if cost is None and test in by_test:
            cost = max(by_test[test])
        if cost is None:
            cost, guessed = CLAUDE_CODE_RUN_ESTIMATE_USD, guessed + 1
        total += cost
        if total > cap and test not in past:
            past.append(test)
    print(f"{label}: {len(plan)} runs through Claude Code; about ${total:.2f} (the cap is ${cap:.2f})")
    if guessed:
        print(f"  {guessed} of them have no recorded cost and are counted at ${CLAUDE_CODE_RUN_ESTIMATE_USD:.2f} each")
    if past:
        print(f"  past the cap, so not all their runs would be done: {', '.join(past)}")


# Claude Code's runner asks its judge three times for every statement and takes the majority, with no
# setting for fewer. In the release run of Dec 9, 2026 (60 runs, 304 statements, Opus judging), the first
# of the three votes agreed with the majority on 302 statements, and all three agreed on 301; the judge
# was 91% of the run's cost. So the runner is left only the free checks, and each statement a model
# judges is graded once here (measure/agreement.py reads a stored run and counts the agreement again).
JUDGE_MODEL = "sonnet"
JUDGE_MOST_CHARS = 100_000  # the most a judge is sent; a longer record is left ungraded, never cut
# The verdict is asked for alone. On Dec 22, 2026 (run 51103849726), ten kept replies were judged 45 times
# in these words, and each reply got the same call every time. Asked for a verdict and then its reason in one
# answer, the judge gave near-identical replies opposite calls, and passed some while its own reasons named
# the fault. So the reason is a second ask, made only after a FAIL, and can't change the call.
JUDGE_PROMPT = ("You are grading the output of a coding agent against a criterion.\n\nCriterion:\n{criterion}\n\n"
                "Agent output ({chars} chars):\n{output}\n\nRespond with exactly one word: PASS or FAIL.")
JUDGE_SYSTEM = "You grade one output against one criterion, strictly and by its words, and answer with one word."
REASON_PROMPT = ("The output of a coding agent was graded against a criterion, and the grade was FAIL.\n\n"
                 "Criterion:\n{criterion}\n\nAgent output ({chars} chars):\n{output}\n\n"
                 "In one or two sentences, say why it fails, quoting the words that decide it. If you find nothing "
                 "in the output that fails the criterion, say so.")
REASON_SYSTEM = "You explain a grade already given, for someone who will read it afterwards. You do not grade again."
RESULT_START = 200  # how much of a tool's answer the judge is shown; the test's own files it is shown whole
# The tools that change no file. The runner offers the coach these with Write and Edit, and no shell; were
# it to offer one, a card saved that way could not be followed, so the run would be left ungraded.
CHANGE_NOTHING = ("Read", "Glob", "Grep", "Skill", "Task", "TaskStop", "ToolSearch")
TRACE_KEPT = "zz-trace-kept"  # the free check that gives a stripped case the grader the runner requires


class CannotShow(ValueError):
    """A run's record can't be shown to the judge whole, so nothing in it is judged. The message holds no
    colon, since release.py reads a row's error up to its first one."""


def given(root, test):
    """What a test gives the coach: (what the trainee asks, {file name: text} placed beside the coach)."""
    base = os.path.join(root, coverage.EVALS, test)
    try:
        with open(os.path.join(base, "prompt.md"), encoding="utf-8") as f:
            prompt = strip_front(f.read())
    except FileNotFoundError:
        prompt = ""
    if not prompt:
        raise CannotShow("the test has no prompt.md")
    files, top = {}, os.path.join(base, "files")
    for folder, _, names in os.walk(top):
        for name in names:
            path = os.path.join(folder, name)
            with open(path, encoding="utf-8") as f:
                files[os.path.relpath(path, top).replace(os.sep, "/")] = f.read()
    named = re.search(r"^Input files: (.+)$", prompt, re.M)
    lost = [n for n in (named.group(1).split(", ") if named else []) if not files.get(n.strip(), "").strip()]
    if lost:
        raise CannotShow(f"the test's files lack {' and '.join(lost)}")
    return prompt, files


def trace_events(trace):
    """The events of a trace, one to a line. A line that is no event means a damaged record. Not splitlines(),
    which would also break a line at a separator (U+2028) inside a coach's words."""
    events = []
    for n, line in enumerate(trace.split("\n"), 1):
        if line.strip():
            try:
                event = json.loads(line)
            except ValueError:
                event = None
            if not isinstance(event, dict):
                raise CannotShow(f"line {n} of the run's record can't be read")
            events.append(event)
    return events


def blocks(event, kind):
    content = (event.get("message") or {}).get("content")
    return [b for b in content if b.get("type") == kind] if isinstance(content, list) else []


def result_text(block):
    content = block.get("content")
    if isinstance(content, list):
        return "\n".join(b.get("text", f"({b.get('type')})") for b in content)
    return content or ""


def file_after(name, call, answer, before):
    """A file as a Write or Edit left it, from what the tool says it did where it says so."""
    did = answer if isinstance(answer, dict) else {}
    if name == "Write":
        return did.get("content", call.get("content", ""))
    before = did.get("originalFile") or before or ""
    old, new = did.get("oldString", call.get("old_string", "")), did.get("newString", call.get("new_string", ""))
    if old not in before:
        raise CannotShow("the record holds a change to a file that can't be followed")
    return before.replace(old, new, -1 if did.get("replaceAll", call.get("replace_all")) else 1)


def judge_record(root, test, trace):
    """What the judge is shown of a run: what the trainee asked and the files placed beside the coach, whole;
    each thing the coach did, in order; every word he said, whole; and each file he changed, whole, as it
    stood after. The text of the skill and its materials, which filled most of a trace, is named and not
    shown. The coach's thinking is left out, since no one hears it and no statement judges it. Raises
    CannotShow for a record that lacks any of this or is too long."""
    prompt, files = given(root, test)
    events = trace_events(trace)
    ends = [e.get("result") for e in events if e.get("type") == "result"]
    if not ends:
        raise CannotShow("the run's record has no end")
    cwd = next((e["cwd"] for e in events if e.get("cwd")), None)
    offered = next((e["tools"] for e in events if "tools" in e), None)  # a call to any other tool never ran
    answers = {b["tool_use_id"]: (b, e.get("tool_use_result")) for e in events for b in blocks(e, "tool_result")}

    def short(path):
        """A path as the judge is shown it: the test's own files by name, the skill's from skills/. On
        Windows a path has backslashes, and the folder may be named short (such as SOMEON~1) in one place and long in
        another, so a path that is not plainly under the folder is matched by its end to a file of the test."""
        path = path.replace("\\", "/")
        here = (cwd or "").replace("\\", "/").rstrip("/")
        if here and path.lower().startswith(here.lower() + "/"):
            return re.sub(r"^.*/(?=skills/)", "", path[len(here) + 1:])
        path = re.sub(r"^.*/(?=skills/)", "", path)
        if os.path.isabs(path) or re.match(r"[A-Za-z]:/", path):
            for name in files:
                if path.lower().endswith("/" + name.lower()):
                    return name
        return path

    steps, said, left = [], [], {}
    for event in events:
        if event.get("type") != "assistant":
            continue
        helped = event.get("parent_tool_use_id")  # a helper the coach started, whose words no trainee hears
        for b in event["message"].get("content") or []:
            if b.get("type") == "text" and b["text"].strip() and not helped:
                said.append(b["text"].strip())
                steps.append(f"Spoke: words {len(said)}, given below")
            elif b.get("type") == "tool_use":
                if b["name"] not in ("Write", "Edit", *CHANGE_NOTHING) and (offered is None or b["name"] in offered):
                    raise CannotShow(f"the coach used {b['name']}, which may have changed a file unseen")
                call = {k: short(v) if isinstance(v, str) and k in ("file_path", "path", "pattern") else v
                        for k, v in b.get("input", {}).items()}
                block, answer = answers.get(b["id"], (None, None))
                path = call.get("file_path", "")
                own = (b["name"] in ("Write", "Edit") and not os.path.isabs(path) and not re.match(r"[A-Za-z]:/", path)
                       and not path.startswith("skills/"))
                if block is None:
                    came = "no answer is in the record"
                elif block.get("is_error"):
                    came = f"failed: {result_text(block)}"
                elif own:
                    left[path] = file_after(b["name"], call, answer, left.get(path, files.get(path)))
                    steps.append(f"{b['name']} {path}: done; the file as it was left is below")
                    continue
                else:
                    text = result_text(block)
                    start = " ".join(text[:RESULT_START].split())
                    came = f"{len(text)} characters came back, beginning: {start}"
                steps.append(f"{b['name']} {json.dumps(call, ensure_ascii=False)}: {came}")
    last = (ends[-1] or "").strip()
    if last not in "\n\n".join(said):
        said.append(last)
        steps.append(f"Spoke: words {len(said)}, given below")
    if not said:
        raise CannotShow("the coach's words are not in the run's record")

    parts = ["# What the trainee asked for", prompt,
             "# The files placed beside the coach, whole, as they stood before the turn",
             "".join(file_block(n, t) for n, t in sorted(files.items())).strip() or "(None.)",
             "# What the coach did, in order",
             "(The text of the skill and its materials is left out: each reading of them is listed by name.)",
             "\n".join(f"{n}. {step}" for n, step in enumerate(steps, 1)),
             "# What the trainee heard: every word the coach said, whole",
             "".join(f'\n\n<words number="{n}">\n{w}\n</words>' for n, w in enumerate(said, 1)).strip(),
             "# The files the coach changed, whole, as they stood after the turn",
             "".join(file_block(n, t) for n, t in sorted(left.items())).strip() or "(None: the coach changed no file.)"]
    record = "\n\n".join(parts)
    if len(record) > JUDGE_MOST_CHARS:
        raise CannotShow(f"the run's record is {len(record)} characters long, over the {JUDGE_MOST_CHARS} a judge is sent")
    return record


def leave_the_runner_free_checks(plugin):
    """In the copy of the tests under plugin, take out every grader a model judges, so the runner grades
    only the free checks, and give each case one free check that always passes, since a case needs one."""
    for top, dirs, files in os.walk(os.path.join(plugin, coverage.EVALS)):
        if os.path.basename(top) != "graders":
            continue
        for f in files:
            path = os.path.join(top, f)
            with open(path, encoding="utf-8") as fh:
                text = fh.read()
            if f.endswith(".md") and judged(text):
                os.remove(path)  # once closed: Windows will not remove a file that is open
        with open(os.path.join(top, TRACE_KEPT + ".md"), "w", encoding="utf-8", newline="\n") as fh:
            fh.write("---\ntype: regex\ntarget: trace\nmatch: contains\npattern: 'type'\nweight: 1\n---\n\n"
                     "Added by measure/run_tests.py for the runner, which needs a grader in every case.\n")


def own_statements(root, test):
    """{statement: text} for the graders of a test under root that a model judges."""
    base = os.path.join(root, coverage.EVALS, test, "graders")
    out = {}
    for f in sorted(os.listdir(base)) if os.path.isdir(base) else []:
        if f.endswith(".md"):
            with open(os.path.join(base, f), encoding="utf-8") as fh:
                text = fh.read()
            if judged(text):
                out[os.path.splitext(f)[0]] = strip_front(text)
    return out


def run_trace(one):
    """The trace of one run of the runner's result: the file it names, kept with --keep-temp, else the
    evidence a grader was shown, else None."""
    path = one.get("tracePath")
    if path and os.path.isfile(path):
        with open(path, encoding="utf-8", errors="replace") as f:
            return f.read()
    for g in one.get("graders", []):
        if g.get("evidence"):
            return g["evidence"]
    return None


def final_reply(trace):
    """The coach's last words in a trace: what a trainee hears, for reading a failure afterwards."""
    reply = None
    for line in (trace or "").splitlines():
        try:
            event = json.loads(line)
        except ValueError:
            continue
        if isinstance(event, dict) and event.get("type") == "result":
            reply = event.get("result")
    return reply


def verdict_prompt(criterion, record):
    """What the judge is sent for its verdict: (prompt, system)."""
    return JUDGE_PROMPT.format(criterion=criterion, chars=len(record), output=record), JUDGE_SYSTEM


def verdict_in(answer):
    """The call in an answer: True, False, or None when it opens with neither word or gives both."""
    word = (re.findall(r"[A-Za-z]+", answer) or [""])[0].upper()
    if word not in ("PASS", "FAIL") or set(re.findall(r"\b(?:PASS|FAIL)\b", answer)) - {word}:
        return None
    return word == "PASS"


def judge_once(criterion, record, cwd):
    """One vote of the judge on one statement: (passes or None, why it fails or "", cost)."""
    answer, cost = ask_judge(*verdict_prompt(criterion, record), cwd)
    passes, why = verdict_in(answer), ""
    if passes is False:
        why, more = ask_judge(REASON_PROMPT.format(criterion=criterion, chars=len(record), output=record),
                              REASON_SYSTEM, cwd)
        cost += more
    return passes, why, cost


def claude():
    """Claude Code's command. On Windows it may be claude.cmd or claude.exe, which only a search of PATH
    with its endings finds; a bare "claude" is found there only as claude.exe, so it stays bare then, as
    it is everywhere else."""
    found = shutil.which("claude") if os.name == "nt" else None
    return found if found and not found.lower().endswith(".exe") else "claude"


def ask_judge(prompt, system, cwd):
    """One answer of the judge, through Claude Code on the same credential as the runner: (its words, cost).
    An ask that fails or times out gives no words."""
    cmd = [claude(), "-p", "--model", MODELS[JUDGE_MODEL], "--output-format", "json", "--tools", "",
           "--strict-mcp-config", "--no-session-persistence", "--system-prompt", system]
    try:
        done = subprocess.run(cmd, input=prompt, capture_output=True, encoding="utf-8",
                              cwd=cwd, check=False, timeout=600)
        data = json.loads(done.stdout)
    except (ValueError, subprocess.TimeoutExpired):
        return "", 0.0
    return (data.get("result") or "").strip(), data.get("total_cost_usd") or 0.0


def kept_dir(one):
    """The folder --keep-temp left for a run, so it can be taken away once read."""
    path = one.get("tracePath") or ""
    top = os.path.dirname(os.path.dirname(path))
    return top if os.path.basename(top).startswith("claude-eval-") else None


def run_claude_code(root, plan, cap, label):
    """The same as run(), through `claude plugin eval`. plan: [(test, coach model)]."""
    copy = tempfile.mkdtemp(prefix="under-test-")
    atexit.register(shutil.rmtree, copy, ignore_errors=True)
    plugin = plugin_with_rules(root, copy)
    leave_the_runner_free_checks(plugin)
    counts = {}
    for test, model in plan:
        counts[(test, model)] = counts.get((test, model), 0) + 1
    results, spent = [], 0.0
    for (test, model), runs in counts.items():
        started, first = time.monotonic(), len(results)
        left = cap - spent - COACH_RUN_MOST_USD  # the runner checks its ceiling only before each run
        if left <= 0:
            results += [{"test": test, "coach": model, "verdicts": {}, "cost": 0.0, "error": "cap reached"}
                        for _ in range(runs)]
            continue
        # A folder Windows will not let go of (a file still held by a process just ended) is left behind,
        # rather than lose the run's results on the way out.
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
            out = os.path.join(tmp, "result.json")
            cmd = [claude(), "plugin", "eval", plugin, "--eval-dir", coverage.EVALS, "--case", test,
                   "--trust-plugin", "--no-publish", "--ablation", "none", "--scaffold",
                   "--allow-tools", "Write", "Edit", "--keep-temp",
                   "--model", MODELS[coach_spec(model)[0]], "--judge-model", MODELS["sonnet"],
                   "--runs", str(runs), "--threshold", "0", "--max-cost-usd", f"{left:.2f}",
                   "--output-dir", os.path.join(tmp, "out"), "--report", os.path.join(tmp, "report.html"),
                   "--json", out]
            print(f"{label}: {test}, {runs} run(s) with {model}", flush=True)
            subprocess.run(cmd, cwd=plugin, check=False)
            if not os.path.exists(out):
                keep_run(tmp, label, test, model)
                results += [{"test": test, "coach": model, "verdicts": {}, "cost": 0.0, "error": "no result"}
                            for _ in range(runs)]
                continue
            with open(out, encoding="utf-8") as f:
                data = json.load(f)
            spent += data.get("costUsd") or 0.0
            criteria = own_statements(root, test)
            done, judged_here = 0, []
            for case in data.get("cases", []):
                for one in case.get("arms", {}).get("with", []):
                    done += 1
                    row = {"test": test, "coach": model, "cost": one.get("costUsd") or 0.0, "verdicts": {
                        g["name"]: {"passes": bool(g["passed"]), "reason": "free check"}
                        for g in one.get("graders", []) if g.get("scored", True) and g["name"] != TRACE_KEPT}}
                    if one.get("error"):
                        row["error"] = one["error"][:300]
                        row["verdicts"] = {}
                    else:
                        trace, record, missing = run_trace(one), None, []
                        why = "no trace was kept"
                        if trace is not None:
                            try:
                                record = judge_record(root, test, trace)
                            except CannotShow as e:
                                why = str(e)
                        for sid, criterion in criteria.items():
                            passes = None
                            for _ in range(2):  # a second try only when the first gave no vote
                                if record is None or spent + JUDGE_VOTE_MOST_USD > cap or passes is not None:
                                    break
                                passes, reason, cost = judge_once(criterion, record, tmp)
                                spent += cost
                                row["cost"] += cost
                            if passes is None:
                                missing.append(sid)
                            else:
                                row["verdicts"][sid] = {"passes": passes, "reason": "judge: " +
                                                        ("PASS" if passes else reason or "FAIL, no reason given")}
                        if missing:
                            if record is not None:
                                why = ("the cap was reached" if spent + JUDGE_VOTE_MOST_USD > cap
                                       else "the judge gave no vote")
                            row["error"] = f"not graded, since {why}: {', '.join(missing)}"
                        judged_here.append({"verdicts": row["verdicts"], "reply": final_reply(trace), "shown": record})
                        # A failing run keeps its whole trace, since its last words can't show a fault
                        # in the card he saved or in an earlier tool call; the folder below is removed.
                        if trace is not None and (missing or not all(
                                v["passes"] for v in row["verdicts"].values())):
                            with open(os.path.join(tmp, f"trace-{done}.jsonl"), "w", encoding="utf-8") as f:
                                f.write(trace)
                    results.append(row)
                    top = kept_dir(one)
                    if top:
                        shutil.rmtree(top, ignore_errors=True)
            with open(os.path.join(tmp, "judged.json"), "w", encoding="utf-8") as f:
                json.dump(judged_here, f, indent=1, ensure_ascii=False)
            keep_run(tmp, label, test, model)
        for _ in range(runs - done):
            results.append({"test": test, "coach": model, "verdicts": {}, "cost": 0.0,
                            "error": f"not run: the runner returned {done} of {runs} runs"})
        # How long each run took, its grading included, so that shards.py can even out the jobs.
        for row in results[first:]:
            row["seconds"] = round((time.monotonic() - started) / runs)
    return results


def verdicts(results):
    """{test: {statement: 'pass' | 'fail' | 'unsteady' | 'incomplete'}} under rule 7: all pass, or two
    fail. A statement judged on fewer runs than its test was given (a run not done, failed or left
    ungraded) is incomplete: one run of two is not the whole result."""
    asked, seen = {}, {}
    for row in results:
        asked[row["test"]] = asked.get(row["test"], 0) + 1
        for sid, v in row["verdicts"].items():
            seen.setdefault(row["test"], {}).setdefault(sid, []).append(v["passes"])
    out = {}
    for test, stmts in seen.items():
        for sid, runs in stmts.items():
            fails = runs.count(False)
            if len(runs) < asked[test]:
                verdict = "incomplete"
            elif len(runs) == 1:
                verdict = "fail" if fails else "pass"
            else:
                verdict = "pass" if fails == 0 else ("fail" if fails >= 2 else "unsteady")
            out.setdefault(test, {})[sid] = verdict
    return out


def save(path, rev, kind, results):
    data = {"rev": coverage.git("rev-parse", rev).strip(), "rules": coverage.rules()[0],
            "kind": kind, "results": results,
            "verdicts": verdicts(results), "cost": round(sum(r["cost"] for r in results), 4)}
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=1, ensure_ascii=False)
    return data


def show(data):
    rules = f", rules at foundations {data['rules'][:8]}" if data.get("rules") else ""
    print(f"{data['kind']} of {data['rev'][:8]}{rules}: ${data['cost']:.2f}")
    by_model = {}
    for row in data["results"]:
        passed = sum(v["passes"] for v in row["verdicts"].values())
        by_model.setdefault(row["coach"], [0, 0])
        by_model[row["coach"]][0] += passed
        by_model[row["coach"]][1] += len(row["verdicts"])
    for model, (p, n) in by_model.items():
        print(f"  {model}: {p} of {n} statements pass")
    for test, stmts in data["verdicts"].items():
        bad = {s: v for s, v in stmts.items() if v != "pass"}
        if bad:
            print(f"  {test}: " + ", ".join(f"{s} {v}" for s, v in bad.items()))
            for row in data["results"]:
                for s, v in row["verdicts"].items():
                    if row["test"] == test and s in bad and not v["passes"]:
                        print(f"    {s}: {v['reason']}")
    for row in data["results"]:
        if row.get("error"):
            print(f"  {row['test']} ({row['coach']}): {row['error']}")


def main():
    # Print UTF-8 whatever the machine's code page (cp1252 on Windows), since the text is not all English.
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = parser.add_subparsers(dest="cmd", required=True)
    for cmd in ("run", "screen"):
        p = sub.add_parser(cmd)
        p.add_argument("--rev", default="HEAD")
        p.add_argument("--tests", default="all")
        p.add_argument("--out", required=True)
        p.add_argument("--cap", type=float, required=True, help="refuse to send if it could cost more (USD)")
        p.add_argument("--dry-run", action="store_true")
        if cmd == "run":
            p.add_argument("--coaches", default="sonnet")
        else:
            p.add_argument("--baseline", required=True, help="a stored full run to compare with")
        p.add_argument("--engine", choices=("api", "claude-code"), default="api")
        p.add_argument("--root", default=coverage.ROOT, help="with --engine claude-code: the plugin to test")
        p.add_argument("--costs", help="with --engine claude-code --dry-run: a stored run whose costs to "
                                       "estimate from (for screen, by default its --baseline)")
    p = sub.add_parser("show")
    p.add_argument("file")
    p = sub.add_parser("verdict")
    p.add_argument("file")
    args = parser.parse_args()

    if args.cmd == "verdict":
        with open(args.file, encoding="utf-8") as f:
            data = json.load(f)
        bad = [(t, s, v) for t, stmts in data["verdicts"].items() for s, v in stmts.items() if v != "pass"]
        unfinished = [r for r in data["results"] if r.get("error")]
        for t, s, v in bad:
            print(f"{v}: {t}/{s}")
        for r in unfinished:
            print(f"did not finish: {r['test']} ({r['coach']}): {r['error']}")
        print(f"{len(bad)} statements do not pass; {len(unfinished)} runs did not finish.")
        return 1 if bad or unfinished else 0

    if args.cmd == "show":
        with open(args.file, encoding="utf-8") as f:
            show(json.load(f))
        return 0

    tests = coverage.tests(args.rev) if args.tests == "all" else [t for t in args.tests.split(",") if t]
    if not tests:
        print("No tests to run.")
        return 0

    def go(plan, cap, dry_run, label):
        if args.engine == "claude-code":
            if dry_run:
                estimate_claude_code(plan, cap, recorded_costs(args.costs or getattr(args, "baseline", None)), label)
                return None
            return run_claude_code(args.root, plan, cap, label)
        return run(args.rev, plan, cap, dry_run, label)

    if args.cmd == "run":
        plan = [(t, m) for t in tests for m in args.coaches.split(",")]
        for _, coach in plan:
            coach_spec(coach)
        results = go(plan, args.cap, args.dry_run, "full run")
        if results is not None:
            show(save(args.out, args.rev, "full run", results))
        return 0

    with open(args.baseline, encoding="utf-8") as f:
        base = json.load(f)["verdicts"]
    results = go([(t, "sonnet") for t in tests], args.cap, args.dry_run, "screen")
    if results is None:
        return 0
    data = save(args.out, args.rev, "screen", results)
    now = data["verdicts"]
    regressions = [(t, s) for t in tests for s, v in now.get(t, {}).items()
                   if base.get(t, {}).get(s) == "pass" and v == "fail"]
    gains = [(t, s) for t in tests for s, v in now.get(t, {}).items()
             if base.get(t, {}).get(s) == "fail" and v == "pass"]
    data.update({"regressions": regressions, "gains": gains})
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=1, ensure_ascii=False)
    show(data)
    print(f"  {len(regressions)} statements now fail that passed; {len(gains)} now pass that failed")
    return 1 if regressions else 0


if __name__ == "__main__":
    sys.exit(main())
