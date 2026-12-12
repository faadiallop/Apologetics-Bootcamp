#!/usr/bin/env python3
"""Guard the standing measure (PLAN.md, section 3): the tests, the checking scripts and the CI
configuration already on `next` judge every pull request as they stand there.

  python3 measure/standing.py BASE HEAD

Run in the repository. Compares HEAD with the point where it left BASE, and exits 1, naming each
file, if any standing file is changed, renamed or removed. A change that only adds files passes.
It reads the diff and never runs a file of the pull request. Standard library only.
"""
import fnmatch
import subprocess
import sys

# What stands: everything under measure/ except its prose, the CI configuration, the site's tests
# and the code the site's checks and browser rounds run through. The site's own source is not here:
# it is what the checks judge.
STANDING = (
    "measure/*",
    ".github/*",
    "site/test/*",
    # The checking code the site's checks run through: packages, compiler and test settings, the
    # pretest step, and every module of the rounds (the rounds and what they import).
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
    print("This change alters the standing measure, which waits for the owner's yes. Changed, renamed or removed:")
    for p in paths:
        print(f"- `{p}`")
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
