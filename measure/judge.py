#!/usr/bin/env python3
"""The testers' judge, on either side of its reading (site/rounds/testers/README.md,
"What is done with the sessions"; the judge's own sheet is measure/judge.md).

The judge is a model that is given no token, no shell and no way to the web, so
that what a session says can reach nothing but a finding's words. Everything that
touches GitHub is done here, the same way every time. .github/workflows/judge.yml
runs this twice, and the judge reads in between.

Run from the repo:
  python3 measure/judge.py gather FOLDER [--since DATE] [--branch NAME]
      Fetch what the judge reads into FOLDER: the new sets of tester sessions,
      the other sets of the last fourteen days, this repo at the branch where
      its work merges, what earlier runs proposed, the author's rules for
      thought and word, and the judge's sheet, filled in, as FOLDER/prompt.md.
      It makes no model call. When no set is new it says so and fetches nothing.
      Prints JSON: {"judge": bool, "why", "repo", "branch", "new": [set],
      "earlier": [set]}.
  python3 measure/judge.py file FOLDER GATHERED.json
      File each finding the judge left in FOLDER/out as an issue labelled
      "by-tester". GATHERED.json is what `gather` printed, kept where the judge
      cannot write. A finding that lacks a line the sheet asks for is refused
      and named; one whose title an open proposal already has is left out.
      Prints JSON: {"filed": [{number, title}], "known": [title],
      "refused": [{file, why}], "summary": bool}.

  --since DATE   judge the sets made since this date, such as 2026-12-01, in
                 place of those made since the release before the latest

A set of sessions is an Actions artifact named "tester-rounds", known by its
number. A set is new when it was made since the release before the latest and no
proposal names it in a "Seen in:" line.

Exit status: 0 done; 1 `file` refused a finding, or the judge left no summary;
2 could not run, which includes reports that are there and cannot be fetched.

The repo is $GITHUB_REPOSITORY, and `gh` reads GH_TOKEN. Standard library only.
"""
import argparse
import datetime
import io
import json
import os
import re
import subprocess
import sys
import time
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
SHEET = os.path.join(HERE, "judge.md")

SETS = "tester-rounds"   # the artifact each set of sessions is kept as (site-round.yml)
LABEL = "by-tester"      # on every issue filed here, and on no other
RELEASE = "release"      # on each release's record (release.yml)
BRANCH = "next"          # where this repo's work merges
RULES = ("faadiallop/foundations", "main")   # the author's rules for thought and word
EARLIER = datetime.timedelta(days=14)        # how far back a second witness may be looked for
LARGEST = 5_000_000   # bytes: a tester's report is some tens of thousands; a larger file is left out
LONGEST = 60000       # characters: GitHub refuses an issue's body above 65,536
BOT = "github-actions[bot]"   # who an issue filed with the Actions token is by

SEEN = re.compile(r"^Seen in:(.*)$", re.M)
STANDS = "From simulated testers, not from real users."
ANSWER = "To answer, close this with a comment."

ISSUE = ("select(.pull_request | not) | {number, title, body, state, reason: .state_reason, "
         "closed_at, created_at, labels: [.labels[].name], author: .user.login, "
         "association: .author_association}")
SAID = "{author: .user.login, association: .author_association, body, created_at}"
SET = (".artifacts[] | {id, created_at, expired, commit: .workflow_run.head_sha, "
       "home: .workflow_run.repository_id, made_in: .workflow_run.head_repository_id}")


class Refused(Exception):
    """GitHub, or git, would not do what was asked."""


def when(text):
    """A time GitHub gave, or a date the author did, as a time in UTC."""
    at = datetime.datetime.fromisoformat(text.strip().replace("Z", "+00:00"))
    return at if at.tzinfo else at.replace(tzinfo=datetime.timezone.utc)


# ---------------------------------------------------------------- the rules


def ours(issue):
    """Whether an issue is one the judge's script filed, or the author's own.
    This repo is public: only these count as proposals, whatever a label says."""
    return issue["author"] == BOT or issue["association"] == "OWNER"


def declined(issue):
    """Whether the author closed a proposal without wanting it."""
    return issue["state"] != "open" and (issue["reason"] == "not_planned" or "declined" in issue["labels"])


def own_sets(sets):
    """The sets made by runs of this repo's own branches. A pull request from a
    fork runs here too, and may keep an artifact under any name; what such a
    run kept is never read as a set of sessions."""
    return [{"id": s["id"], "created_at": s["created_at"], "expired": s["expired"], "commit": s["commit"]}
            for s in sets if s["commit"] and s["home"] and s["home"] == s["made_in"]]


def went_out(records):
    """When each release that went out was recorded. A record closed as not
    planned is of a release that did not."""
    return [r["created_at"] for r in records if r["reason"] != "not_planned"]


def numbers(body):
    """The whole numbers on a text's "Seen in:" lines. A commit's letters and
    digits run together, so no part of one is taken for a number."""
    return {n for line in SEEN.findall(body or "") for n in re.findall(r"\b\d+\b", line)}


def seen(issues):
    """The sets of sessions that a proposal, open or closed, already names in a
    "Seen in:" line: their numbers, as written."""
    return {n for issue in issues for n in numbers(issue["body"])}


def sort_sets(sets, releases, named, now, since=None):
    """The sets of sessions a run of the judge reads, as (new, earlier), each
    oldest first. `sets` are {id, created_at, expired, ...}; `releases` are the
    times the releases were recorded; `named` is `seen`'s answer.

    New: made since the release before the latest (or since `since`, when the
    author gives a time), still kept, and named in no "Seen in:" line. A set a
    release made is older than that release's record, so each run a release
    starts reads that release's set and any made by hand since the one before.
    With fewer than two releases every set kept is in reach.
    Earlier: the other sets of the last fourteen days, for a second witness."""
    start = since
    if start is None:
        records = sorted(when(r) for r in releases)
        start = records[-2] if len(records) > 1 else None
    kept = sorted((s for s in sets if not s["expired"]), key=lambda s: when(s["created_at"]))
    new = [s for s in kept if str(s["id"]) not in named
           and (start is None or when(s["created_at"]) > start)]
    earlier = [s for s in kept if s not in new and now - when(s["created_at"]) <= EARLIER]
    return new, earlier


def finding(text):
    """A finding as the judge writes it, as (title, body): the title alone on
    the first line, and the body below it."""
    title, _, body = text.strip().partition("\n")
    return title.strip(), body.strip()


def proposal(text, sets):
    """What keeps a finding from being filed, as a list of reasons; empty when
    it may be. The lines asked for are those measure/judge.md sets out. `sets`
    are the numbers of the sets this run fetched: a finding must name one,
    since that line is how a later run knows the set was read."""
    title, body = finding(text)
    if not title or not body:
        return ["it needs its title alone on the first line and its body below"]
    lines = [line.strip() for line in body.splitlines()]
    wrong = []
    if not numbers(body) & {str(s) for s in sets}:
        wrong.append('no "Seen in:" line names a set of sessions this run read, by its number')
    if STANDS not in lines:
        wrong.append(f'it lacks the line "{STANDS}"')
    if title.startswith("Question:"):
        if lines[-1] != ANSWER:
            wrong.append(f'a question ends with the line "{ANSWER}"')
    elif not any(line.startswith("Standard:") for line in lines):
        wrong.append('no line starts "Standard:"')
    if len(body) > LONGEST:
        wrong.append(f"its body is over {LONGEST} characters")
    return wrong


# ---------------------------------------------------------------- GitHub


class GitHub:
    """What the judge's script asks of GitHub, through `gh api`."""

    def __init__(self, repo, pause=1.0):
        self.repo, self.pause = repo, pause

    def _call(self, method, path, fields=(), jq="."):
        command = ["gh", "api", "-X", method, path, "--jq", jq] + list(fields)
        if method == "GET":
            command.append("--paginate")
        done = subprocess.run(command, capture_output=True, encoding="utf-8")
        if done.returncode:
            raise Refused(f"gh api {method} {path}: {done.stderr.strip()}")
        if method != "GET":
            time.sleep(self.pause)   # GitHub asks for a second between writes
        return [json.loads(line) for line in done.stdout.splitlines() if line.strip()]

    def proposals(self):
        """The issues labelled "by-tester", open and closed."""
        return self._call("GET", f"repos/{self.repo}/issues?state=all&per_page=100&labels={LABEL}",
                          jq=".[] | " + ISSUE)

    def said(self, number):
        """An issue's comments, oldest first."""
        return self._call("GET", f"repos/{self.repo}/issues/{number}/comments?per_page=100",
                          jq=".[] | " + SAID)

    def releases(self):
        """The releases' records: [{created_at, reason}]."""
        return self._call("GET", f"repos/{self.repo}/issues?state=all&per_page=100&labels={RELEASE}",
                          jq=".[] | select(.pull_request | not) | {created_at, reason: .state_reason}")

    def sets(self):
        """Every artifact kept under the sets' name, and which repo's run made
        it: [{id, created_at, expired, commit, home, made_in}]."""
        return self._call("GET", f"repos/{self.repo}/actions/artifacts?per_page=100&name={SETS}", jq=SET)

    def fetch(self, number, folder):
        """Unpack one set's reports into `folder`: their names. Only its `.json`
        and `.md` files are kept, each under its own name with no folder, so
        that nothing in the archive chooses where it is written."""
        path = f"repos/{self.repo}/actions/artifacts/{number}/zip"
        done = subprocess.run(["gh", "api", path], capture_output=True)
        if done.returncode:
            raise Refused(f"gh api GET {path}: {done.stderr.decode('utf-8', 'replace').strip()}")
        try:
            archive = zipfile.ZipFile(io.BytesIO(done.stdout))
        except zipfile.BadZipFile:
            raise Refused(f"gh api GET {path}: what came back is no archive") from None
        os.makedirs(folder, exist_ok=True)
        names = []
        for item in archive.infolist():
            name = os.path.basename(item.filename)
            if name.endswith((".json", ".md")) and item.file_size <= LARGEST:
                with open(os.path.join(folder, name), "wb") as out:
                    out.write(archive.read(item))
                names.append(name)
        if not names:
            raise Refused(f"gh api GET {path}: the archive holds no report")
        return sorted(names)

    def clone(self, repo, branch, folder):
        """The files of a public repo at `branch`, with no history, into `folder`."""
        done = subprocess.run(["git", "clone", "--quiet", "--depth", "1", "--branch", branch,
                               f"https://github.com/{repo}", folder],
                              capture_output=True, encoding="utf-8")
        if done.returncode:
            raise Refused(f"git clone {repo} at {branch}: {done.stderr.strip()}")

    def open(self, title, body):
        """File an issue labelled "by-tester": its number."""
        fields = ["-f", "title=" + title, "-f", "body=" + body, "-f", "labels[]=" + LABEL]
        return self._call("POST", f"repos/{self.repo}/issues", fields, jq="{number}")[0]["number"]


# ---------------------------------------------------------------- the two steps


def listed(folder, sets):
    """The sets of one kind, a line each, for the judge's sheet."""
    return "\n".join(
        f"  - `{folder}/{one['id']}/`: commit {one['commit'][:8]}, made {one['created_at'][:10]}, "
        f"with {', '.join(one['files'])}" for one in sets) or "  - none"


def known(hub, issues, folder):
    """A file for each proposal an earlier run filed: the open ones, and the
    closed ones with what the author himself said on them (why he declined one,
    or his answer to a question)."""
    os.makedirs(folder, exist_ok=True)
    for issue in issues:
        closed = issue["state"] != "open"
        state = "Open" if not closed else "Closed by the author as declined" if declined(issue) \
            else f"Closed as done on {(issue['closed_at'] or '')[:10]}"
        text = f"# #{issue['number']} {issue['title']}\n\n{state}.\n\n{(issue['body'] or '').strip()}\n"
        for said in hub.said(issue["number"]) if closed else []:
            if said["association"] == "OWNER":
                text += f"\n## The author said, on {said['created_at'][:10]}\n\n{(said['body'] or '').strip()}\n"
        with open(os.path.join(folder, f"{issue['number']}.md"), "w", encoding="utf-8") as out:
            out.write(text)


def gather(hub, folder, now, since=None, branch=BRANCH):
    """Fetch what the judge reads into `folder`, and say whether there is
    anything to judge. Nothing is fetched when no set of sessions is new."""
    issues = [issue for issue in hub.proposals() if ours(issue)]
    new, earlier = sort_sets(own_sets(hub.sets()), went_out(hub.releases()), seen(issues), now, since)
    result = {"repo": hub.repo, "branch": branch, "new": new, "earlier": earlier}
    if not new:
        start = since.date().isoformat() if since else "the release before the latest"
        return dict(result, judge=False, why=f"No set of sessions is new: none was made since {start} "
                    "that a proposal does not already name.")
    for kind, sets in (("sets", new), ("earlier", earlier)):
        for one in sets:
            one["files"] = hub.fetch(one["id"], os.path.join(folder, kind, str(one["id"])))
    hub.clone(hub.repo, branch, os.path.join(folder, "project"))
    hub.clone(RULES[0], RULES[1], os.path.join(folder, "foundations"))
    known(hub, issues, os.path.join(folder, "issues"))
    os.makedirs(os.path.join(folder, "out"), exist_ok=True)
    with open(SHEET, encoding="utf-8") as sheet:
        text = sheet.read()
    for name, value in (("repo", hub.repo), ("branch", branch), ("new", listed("sets", new)),
                        ("earlier", listed("earlier", earlier)), ("example", str(new[0]["id"])),
                        ("commit", new[0]["commit"][:8])):
        text = text.replace("{%s}" % name, value)
    with open(os.path.join(folder, "prompt.md"), "w", encoding="utf-8") as out:
        out.write(text)
    return dict(result, judge=True, why=f"{len(new)} new set{'' if len(new) == 1 else 's'} of sessions "
                f"to judge, with {len(earlier)} earlier for a second witness.")


def file(hub, folder, gathered):
    """File each finding in `folder`/out as an issue, in the order of their
    names. The label is set here and nowhere else. Nothing the judge wrote
    decides which sets were read: that comes from `gathered`, which the judge
    could not write."""
    sets = [one["id"] for one in gathered.get("new", []) + gathered.get("earlier", [])]
    out = os.path.join(folder, "out")
    names = sorted(n for n in os.listdir(out) if n.endswith(".md")) if os.path.isdir(out) else []
    titles = {issue["title"] for issue in hub.proposals() if ours(issue) and issue["state"] == "open"}
    result = {"filed": [], "known": [], "refused": [], "summary": "summary.md" in names}
    asked = False
    for name in [n for n in names if n != "summary.md"]:
        with open(os.path.join(out, name), encoding="utf-8", errors="replace") as written:
            text = written.read()
        title, body = finding(text)
        question = title.startswith("Question:")
        wrong = proposal(text, sets)
        if question and asked:
            wrong.append("a run asks at most one question")
        if wrong:
            result["refused"].append({"file": name, "why": wrong})
        elif title in titles:
            result["known"].append(title)
        else:
            result["filed"].append({"number": hub.open(title, body), "title": title})
            titles.add(title)
            asked = asked or question
    return result


def main(argv=None, hub=None, now=None):
    parser = argparse.ArgumentParser(description="The testers' judge, on either side of its reading.")
    steps = parser.add_subparsers(dest="step", required=True)
    one = steps.add_parser("gather")
    one.add_argument("folder")
    one.add_argument("--since", type=when)
    one.add_argument("--branch", default=BRANCH)
    two = steps.add_parser("file")
    two.add_argument("folder")
    two.add_argument("gathered")
    args = parser.parse_args(argv)
    if hub is None:
        if not os.environ.get("GITHUB_REPOSITORY"):
            print("Could not run: GITHUB_REPOSITORY is not set (as in owner/name).", file=sys.stderr)
            return 2
        hub = GitHub(os.environ["GITHUB_REPOSITORY"])
    try:
        if args.step == "gather":
            now = now or datetime.datetime.now(datetime.timezone.utc)
            result = gather(hub, args.folder, now, args.since, args.branch)
        else:
            with open(args.gathered, encoding="utf-8") as kept:
                result = file(hub, args.folder, json.load(kept))
    except (Refused, OSError, ValueError) as error:
        print(f"Could not run: {error}", file=sys.stderr)
        return 2
    print(json.dumps(result, indent=2))
    return 1 if args.step == "file" and (result["refused"] or not result["summary"]) else 0


if __name__ == "__main__":
    sys.exit(main())
