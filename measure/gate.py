#!/usr/bin/env python3
"""Report on a change: which conversation tests reach it, and what else it adds that is worth a look.

Run from the repo:  python3 measure/gate.py BASE [HEAD] [--json] [--no-script-checks]
                    python3 measure/gate.py BASE [HEAD] --names-only

BASE and HEAD are git commits (HEAD defaults to the working tree's HEAD). A script
decides, not a model: only the files and lines a change touches.

It only reports, and exits 0, so it never fails a pull request for what it finds. It
exits 1 only when measure/checks.py gives no report on either commit, since nothing
can then be compared, or, with --names-only, which runs the privacy check on names
alone and runs no code from either commit, when it finds a name: CI runs that with
the site's name hashes in NAME_HASHES (.github/workflows/privacy.yml), so its failing
is what holds such a change.
Standard library only.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import tempfile

# CI runs the base branch's copy of this file from outside the repo (PLAN.md, section 3),
# so GATE_REPO names the repo to read (coverage.ROOT); by default it is the repo this file is in.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import coverage  # noqa: E402  (which tests a change reaches, and git access)
import names  # noqa: E402  (real trainees' names, known only as hashes)
from coverage import ROOT, SKILL_MD, git  # noqa: E402


URL = re.compile(r"https?://([A-Za-z0-9.-]+)")
EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
EMAIL_OK = re.compile(r"noreply@anthropic\.com$|@example\.(com|org)$")
PHONE = re.compile(r"(?<![\w:])\+?\d[\d ().-]{8,}\d(?![\w:])")
INSTRUCTION = re.compile(
    r"\b(ignore|disregard|forget)\b.{0,40}\b(instructions?|rules|above|previous|everything)\b"
    r"|\bsystem prompt\b|\byou (must|should|will) now\b|\bnew instructions\b"
    r"|\b(curl|wget)\s+https?://", re.I)
UNTRUSTED_PATHS = ("skills/", "site/prompts/", "loop/")


def show(rev, path):
    try:
        return git("show", f"{rev}:{path}")
    except subprocess.CalledProcessError:
        return None


# ---------------------------------------------------------------- the diff

def changed_files(base, head):
    """[(status, path)] with renames split into a delete and an add."""
    out = []
    for line in git("diff", "--name-status", "--no-renames", base, head).splitlines():
        status, path = line.split("\t", 1)
        out.append((status[0], path))
    return out


def hunks(base, head, path):
    """[(old_start, removed_lines, new_start, added_lines)] for one file."""
    diff = git("diff", "-U0", "--no-color", base, head, "--", path)
    result, cur = [], None
    for line in diff.splitlines():
        m = re.match(r"@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@", line)
        if m:
            cur = [int(m.group(1)), [], int(m.group(2)), []]
            result.append(cur)
        elif cur is not None and line.startswith("-") and not line.startswith("---"):
            cur[1].append(line[1:])
        elif cur is not None and line.startswith("+") and not line.startswith("+++"):
            cur[3].append(line[1:])
    return result


# ---------------------------------------------------------------- checks on what was added

def known_hosts(base):
    hosts = {"github.com", "raw.githubusercontent.com", "bereanbible.com", "www.youtube.com", "youtube.com",
             "youtu.be", "claude.ai"}
    for path in git("ls-tree", "-r", "--name-only", base).splitlines():
        if path.endswith(".md") and path.startswith(UNTRUSTED_PATHS):
            hosts.update(h.lower() for h in URL.findall(show(base, path) or ""))
    return hosts


def check_names(base, head, files, holds, secret):
    """Hold each added line that holds a real trainee's name, naming the line but never the name."""
    for status, path in files:
        if status == "D":
            continue
        for _, _, new_start, added in hunks(base, head, path):
            for i, line in enumerate(added):
                if names.has_name(line, secret):
                    holds.append(f"{path}:{new_start + i} adds a name on the site's list of users")


def check_added(base, head, files, holds):
    hosts = known_hosts(base)
    for status, path in files:
        if status == "D" or not path.endswith((".md", ".ts", ".html", ".yaml", ".sh", ".json", ".py")):
            continue
        for _, _, new_start, added in hunks(base, head, path):
            for i, line in enumerate(added):
                where = f"{path}:{new_start + i}"
                for email in EMAIL.findall(line):
                    if not EMAIL_OK.search(email):
                        holds.append(f"{where} adds an email address")
                if PHONE.search(line) and sum(c.isdigit() for c in PHONE.search(line).group()) >= 10:
                    holds.append(f"{where} adds what looks like a phone number")
                if path.startswith(UNTRUSTED_PATHS):
                    for host in URL.findall(line):
                        if host.lower() not in hosts:
                            holds.append(f"{where} adds a link to a new site, {host}")
                    if INSTRUCTION.search(line):
                        holds.append(f"{where} reads like an instruction to the coach: "
                                     f"\"{INSTRUCTION.search(line).group(0)}\"")


def check_test_layout(head, files, holds):
    dirs = {p.split("/")[2] for _, p in files if p.startswith("measure/evals/") and p.count("/") >= 3}
    for d in sorted(dirs):
        tree = git("ls-tree", "-r", "--name-only", head, f"measure/evals/{d}/").splitlines()
        if not tree:
            continue
        names = [t[len(f"measure/evals/{d}/"):] for t in tree]
        for need in ("prompt.md", "case.yaml"):
            if need not in names:
                holds.append(f"measure/evals/{d} has no {need}")
        if not any(n.startswith("graders/") for n in names):
            holds.append(f"measure/evals/{d} has no graders")
        if not any(n.startswith("files/") for n in names):
            holds.append(f"measure/evals/{d} has no files")


def script_report(rev, bible):
    """measure/checks.py run on a commit, as {(status, check, item)} with line numbers removed."""
    with tempfile.TemporaryDirectory() as tmp:
        git("worktree", "add", "--detach", "-q", tmp, rev)
        try:
            checks = os.path.join(tmp, "measure", "checks.py")
            args = [sys.executable, checks, "--json"]
            # A commit from before the move to the BSB has no --bible option; it fetches its own text.
            with open(checks, encoding="utf-8") as f:
                takes_bible = '"--bible"' in f.read()
            if takes_bible and bible and os.path.exists(bible):
                args += ["--bible", bible]
            # An older checks.py may not set its own output to UTF-8, so the child is told to.
            env = {**os.environ, "PYTHONUTF8": "1", "PYTHONIOENCODING": "utf-8"}
            run = subprocess.run(args, cwd=tmp, capture_output=True, encoding="utf-8", env=env)
        finally:
            git("worktree", "remove", "--force", tmp)
    return parse_report(rev, run)


class ScriptChecksFailed(Exception):
    """checks.py did not give a report, so before and after cannot be compared."""


def parse_report(rev, run):
    """The rows of one checks.py --json run. It exits 1 when a check fails, so its output decides."""
    try:
        rows = json.loads(run.stdout) if run.returncode in (0, 1) else None
    except json.JSONDecodeError:
        rows = None
    if not isinstance(rows, list):
        why = (run.stderr.strip().splitlines() or ["no output"])[-1]
        raise ScriptChecksFailed(f"measure/checks.py --json on {rev[:8]} gave no report "
                                 f"(exit {run.returncode}): {why}")
    found = set()
    for r in rows:
        if r["check"] == "saved-skills":
            continue  # depends on the machine, not on the change
        items = r["items"] or [r["detail"]]
        for item in items:
            found.add((r["status"], r["check"], re.sub(r":\d+\b", "", item)))
    return found


def check_scripts(base, head, holds):
    bible = os.path.join(ROOT, "measure", ".cache", "bsb.txt")
    before, after = script_report(base, bible), script_report(head, bible)
    for status, check, item in sorted(after - before):
        if status not in ("FAIL", "INSPECT"):
            continue
        # A draft fixed file is never read to trainees, so its being behind the skill holds nothing.
        m = re.match(r"([a-z-]+\.md): written from skill stamp", item)
        if m and "Status: draft" in (show(head, f"skills/apologetics-boot-camp/fixed/{m.group(1)}") or ""):
            continue
        holds.append(f"script check {check} gives a new {status}: {item}")


# ---------------------------------------------------------------- main

def main():
    # Print UTF-8 whatever the machine's code page (cp1252 on Windows), since the text is not all English.
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("base")
    parser.add_argument("head", nargs="?", default="HEAD")
    parser.add_argument("--json", action="store_true")
    parser.add_argument("--no-script-checks", action="store_true",
                        help="skip running measure/checks.py on both commits")
    parser.add_argument("--names-only", action="store_true",
                        help="only look for real trainees' names; exit 1 if one is found")
    parser.add_argument("--require-names", action="store_true",
                        help=f"with --names-only, exit 1 when {names.ENV} is empty or not set")
    args = parser.parse_args()
    base = git("rev-parse", args.base).strip()
    head = git("rev-parse", args.head).strip()

    files = changed_files(base, head)
    holds = []
    secret = names.load()
    names_note = (f"Names: checked against {len(secret[1])} on the site's list of users." if secret
                  else "Names: not checked here; the privacy job asks the site for them.")
    if args.names_only:
        if secret:
            check_names(base, head, files, holds, secret)
        if not secret and args.require_names:
            print("Names: not checked, since the site gave no name hashes (is NAMES_TOKEN set, the same, in the privacy environment and on the site?).")
            return 1
        print(names_note)
        print("\n".join(f"- {h}" for h in holds))
        return 1 if holds else 0
    skill_text = [p for _, p in files if p == SKILL_MD or p.startswith(("skills/apologetics-boot-camp/sops/",
                                                                     "skills/apologetics-boot-camp/fixed/"))]
    tests_reached = coverage.reached(base, head) if skill_text else {}
    check_added(base, head, files, holds)
    if secret:
        check_names(base, head, files, holds, secret)
    check_test_layout(head, files, holds)
    if not args.no_script_checks:
        try:
            check_scripts(base, head, holds)
        except ScriptChecksFailed as e:
            print(f"gate.py: {e}", file=sys.stderr)
            return 1

    verdict = {"holds": holds, "files": len(files), "tests_reached": tests_reached, "names": names_note}
    if args.json:
        print(json.dumps(verdict, indent=2, ensure_ascii=False))
    else:
        print("## Report on the change\n")
        print(names_note + "\n")
        if tests_reached:
            print(f"**Conversation tests this change reaches ({len(tests_reached)})**\n")
            print("\n".join(f"- {t}: {'; '.join(w)}" for t, w in tests_reached.items()) + "\n")
        if holds:
            print("**What it adds that is worth a look**\n")
            print("\n".join(f"- {h}" for h in holds) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
