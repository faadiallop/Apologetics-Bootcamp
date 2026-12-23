#!/usr/bin/env python3
"""Guard the standing measure (PLAN.md, section 3): the tests, the checking scripts and the CI
configuration already on `next` judge every pull request as they stand there.

  python3 measure/standing.py BASE HEAD

It also holds a change to the teaching (teaching.py) until its pull request's body, given in PR_BODY, says that
its doctrine was checked (CLAUDE.md, "Doctrine check"): it exits 1 while that section is missing, or while a line
of it says that a claim contradicts Scripture or that the reviewer is unsure. It cannot tell whether the check
was done well. With no PR_BODY in the environment, as when a reviewer runs it, it only says that one is needed.

Run in the repository. Compares HEAD with the point where it left BASE and names each standing file
that is changed, renamed or removed. It holds nothing back: this repo is machinery in full under the
merge rule in faadiallop/foundations, so the reviewer judges each named file (CLAUDE.md) and the weekly
digest lists it for the owner. It reads the diff and never runs a file of the pull request. Standard
library only.
"""
import fnmatch
import os
import re
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import teaching  # noqa: E402

STANDING = (
    "measure/*",
    ".github/*",
    "site/test/*",
    "site/package.json",
    "site/package-lock.json",
    "site/tsconfig.json",
    "site/vitest.config.ts",
    "site/scripts/fetch-rules.mjs",
    "site/rounds/package.json",
    "site/rounds/package-lock.json",
    "site/rounds/*.mjs",
)
PROSE = ("measure/PLAN.md", "measure/README.md")
SECTION = re.compile(r"^##+ Doctrine check[ \t]*\n(.*?)(?=^##+ |\Z)", re.M | re.S)
LINE = re.compile(r"^[-*] (Agrees|Settled by the owner|No claim changed|Contradicts|Unsure):[ \t]*\S.*$", re.M)
OPEN = ("Contradicts", "Unsure")


def is_standing(path):
    return path not in PROSE and any(fnmatch.fnmatchcase(path, p) for p in STANDING)


def git(*args):
    return subprocess.run(["git", *args], check=True, capture_output=True, encoding="utf-8").stdout


def touched(base, head):
    """(standing files that exist at the merge base and are changed, renamed or removed by head, teaching files
    that head changes in any way)."""
    fork = git("merge-base", base, head).strip()
    out = git("diff", "--name-status", "--no-renames", "-z", fork, head).split("\0")
    rows = list(zip(out[0::2], out[1::2]))
    return (sorted(p for status, p in rows if status[0] != "A" and is_standing(p)),
            sorted(teaching.among([p for _, p in rows])))


def doctrine(body):
    """Why the doctrine check does not let a change to the teaching through yet, or None."""
    section = SECTION.search((body or "").replace("\r\n", "\n"))
    lines = list(LINE.finditer(section.group(1))) if section else []
    if not lines:
        return "The pull request's body has no `## Doctrine check` with a line for each claim."
    left = [m.group().strip() for m in lines if m.group(1) in OPEN]
    return "Not settled yet:\n" + "\n".join(left) if left else None


def main(argv):
    sys.stdout.reconfigure(encoding="utf-8")
    if len(argv) != 3:
        print(__doc__)
        return 2
    paths, taught = touched(argv[1], argv[2])
    body = os.environ.get("PR_BODY")
    why = doctrine(body) if taught and body is not None else None
    if taught:
        print("This change alters the teaching, so its doctrine is checked (CLAUDE.md): "
              + ", ".join(f"`{p}`" for p in taught) + ".")
        if why:
            print(why)
        print()
    if not paths:
        print("The standing measure is untouched: the change only adds to it, or leaves it alone.")
        return 1 if why else 0
    print("This change alters the standing measure. The reviewer says of each file below whether it now asks for less, and the weekly digest lists it. Changed, renamed or removed:")
    for p in paths:
        print(f"- `{p}`")
    return 1 if why else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
