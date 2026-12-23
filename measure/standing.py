#!/usr/bin/env python3
"""Guard the standing measure (PLAN.md, section 3): the tests, the checking scripts and the CI
configuration already on `next` judge every pull request as they stand there.

  python3 measure/standing.py BASE HEAD

It also holds a change to the teaching (teaching.py) until its pull request's body, given in PR_BODY, says that
its doctrine was checked (CLAUDE.md, "Doctrine check"): it exits 1 while that section is missing or holds a line in
any other form, while a line says that a claim contradicts Scripture or that the reviewer is unsure, and when the
teaching was changed after the commit that was checked. It cannot tell whether the check was done well. With no
PR_BODY in the environment, as when a reviewer runs it, it only says that one is needed.

For a pull request into main, DIGESTS names a file of the issues labelled mason-digest. Then it asks one thing of
the teaching instead: it exits 1 while the change brings main teaching that the owner has not been shown before a
release (release.py, unread). What he was shown is always of next, so teaching that went round next is held.

Run in the repository. Compares HEAD with the point where it left BASE and names each standing file
that is changed, renamed or removed. It holds nothing back: this repo is machinery in full under the
merge rule in faadiallop/foundations, so the reviewer judges each named file (CLAUDE.md) and the weekly
digest lists it for the owner. It reads the diff and never runs a file of the pull request. Standard
library only.
"""
import fnmatch
import json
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
SECTION = re.compile(r"^## Doctrine check[ \t]*\n(.*?)(?=^## |\Z)", re.M | re.S)
CHECKED = re.compile(r"^Checked at ([0-9a-f]{7,40})$")
SETTLED = re.compile(r"^- (?:Agrees: .+\(.*\d.*\).*|Settled by the owner: .*https://\S+.*|No claim changed: .+)$")
HOW = ("Copy the section from the report of the reviewer who did not build this change; never write it yourself. "
       "The forms of its lines are in CLAUDE.md, \"Doctrine check\".")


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


def doctrine(body, taught, head):
    """Why the doctrine check does not let a change to the teaching through yet, or None. Any line that is not in
    a form that settles a claim holds it, so that a slip in the form never lets a doubt pass."""
    lines = [l.strip() for section in SECTION.findall((body or "").replace("\r\n", "\n"))
             for l in section.splitlines() if l.strip()]
    checked = [m.group(1) for m in map(CHECKED.match, lines) if m]
    claims = [l for l in lines if not CHECKED.match(l)]
    if not claims or len(checked) != 1:
        return "The pull request's body has no whole `## Doctrine check`: a line `Checked at <commit>`, and a line for each claim."
    left = [l for l in claims if not SETTLED.match(l)]
    if left:
        return "Not settled:\n" + "\n".join(left)
    try:
        later = git("diff", "--name-only", "--no-renames", checked[0], head, "--", *taught).split()
    except subprocess.CalledProcessError:
        return f"The commit it was checked at, {checked[0]}, is not in this pull request."
    return "The teaching was changed after it was checked, so it is reviewed again: " + ", ".join(later) if later else None


def unshown(digests, base, head):
    """Why a pull request into main may not bring its teaching, or None. It is judged from the point where it left
    main, so a fix that went into main since does not make a list he was shown count for nothing."""
    import release
    with open(digests, encoding="utf-8") as f:
        left = release.unread(json.load(f), git("merge-base", base, head).strip(), head)
    if not left:
        return None
    return ("The owner has not been shown this teaching before a release, so it does not go into main: "
            + ", ".join(left) + ".\nIf it is not in next, take it there by a pull request of its own, and the next "
            "release carries it. If this brings next itself, start the workflow \"Mason digest\" with before_release, "
            "give him its list, and on his yes run this check again. Never merge past this check: the owner's account "
            "can, so GitHub does not stop you.")


def main(argv):
    sys.stdout.reconfigure(encoding="utf-8")
    if len(argv) != 3:
        print(__doc__)
        return 2
    paths, taught = touched(argv[1], argv[2])
    body, digests, why = os.environ.get("PR_BODY"), os.environ.get("DIGESTS"), None
    if taught:
        names = ", ".join(f"`{p}`" for p in taught) + "."
        if digests:
            print("This change brings teaching to main: " + names)
            why = unshown(digests, argv[1], argv[2])
        else:
            print("This change alters the teaching, so its doctrine is checked (CLAUDE.md): " + names)
            why = doctrine(body, taught, argv[2]) if body is not None else None
        if why:
            print(why)
            if not digests:
                print(HOW)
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
