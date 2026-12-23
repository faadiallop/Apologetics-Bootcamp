#!/usr/bin/env python3
"""Guard the standing measure (PLAN.md, section 3): the tests, the checking scripts and the CI
configuration already on `next` judge every pull request as they stand there.

  python3 measure/standing.py BASE HEAD

Run in the repository. Compares HEAD with the point where it left BASE and names each standing file
that is changed, renamed or removed. It holds nothing back: this repo is machinery in full under the
merge rule in faadiallop/foundations, so the reviewer judges each named file (CLAUDE.md) and the weekly
digest lists it for the owner. It reads the diff and never runs a file of the pull request. Standard
library only.
"""
import fnmatch
import subprocess
import sys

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


def is_standing(path):
    return path not in PROSE and any(fnmatch.fnmatchcase(path, p) for p in STANDING)


def git(*args):
    return subprocess.run(["git", *args], check=True, capture_output=True, encoding="utf-8").stdout


def touched(base, head):
    """Paths that exist at the merge base and are changed, renamed or removed by head."""
    fork = git("merge-base", base, head).strip()
    out = git("diff", "--name-status", "--no-renames", "-z", fork, head).split("\0")
    paths = []
    for status, path in zip(out[0::2], out[1::2]):
        if status[0] != "A":
            paths.append(path)
    return sorted(p for p in paths if is_standing(p))


def main(argv):
    sys.stdout.reconfigure(encoding="utf-8")
    if len(argv) != 3:
        print(__doc__)
        return 2
    paths = touched(argv[1], argv[2])
    if not paths:
        print("The standing measure is untouched: the change only adds to it, or leaves it alone.")
        return 0
    print("This change alters the standing measure. The reviewer says of each file below whether it now asks for less, and the weekly digest lists it. Changed, renamed or removed:")
    for p in paths:
        print(f"- `{p}`")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
