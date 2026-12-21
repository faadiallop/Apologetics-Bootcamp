"""Put the runs a measure kept (MEASURE_KEEP: the coach's replies and the files he saved) on a branch
of their own, so that a session can read them with git.

A run's artifacts are served from a storage host that many sessions are not allowed to reach, while
every session can fetch this repo's branches. The branch holds only runs, one folder each, and starts
with no history of its own. The measure's `share` job runs this after each run (measure.yml).

Usage: python3 measure/share_runs.py SRC --remote URL --branch measure-runs --name RUN [--message TEXT]
"""
import argparse
import os
import shutil
import subprocess
import sys
import tempfile

TRIES = 4  # two runs that end together race to push; the loser fetches and tries again


def git(*args, cwd, check=True):
    return subprocess.run(["git", *args], cwd=cwd, check=check, capture_output=True, encoding="utf-8")


def push(cwd, branch):
    """True when the push landed; False when the branch moved under it."""
    return git("push", "-q", "origin", f"HEAD:refs/heads/{branch}", cwd=cwd, check=False).returncode == 0


def start(cwd, remote, branch):
    """A checkout of the branch as it stands, or a new one with no history when it doesn't exist."""
    git("init", "-q", cwd=cwd)
    git("remote", "add", "origin", remote, cwd=cwd)
    if git("fetch", "-q", "--depth", "1", "origin", branch, cwd=cwd, check=False).returncode == 0:
        git("checkout", "-q", "-B", branch, "FETCH_HEAD", cwd=cwd)
    else:
        git("checkout", "-q", "--orphan", branch, cwd=cwd)


def free_name(cwd, name):
    dest, n = name, 1
    while os.path.exists(os.path.join(cwd, dest)):
        n += 1
        dest = f"{name}-{n}"
    return dest


def share(src, remote, branch, name, message):
    """Copy src into the branch as the folder name (name-2 and so on if taken) and push it."""
    if not os.path.isdir(src) or not os.listdir(src):
        print("Nothing kept, so nothing shared.")
        return None
    for _ in range(TRIES):
        with tempfile.TemporaryDirectory() as cwd:
            start(cwd, remote, branch)
            dest = free_name(cwd, name)
            shutil.copytree(src, os.path.join(cwd, dest))
            git("add", "-A", cwd=cwd)
            git("commit", "-q", "-m", message, cwd=cwd)
            if push(cwd, branch):
                print(f"Shared on the branch {branch}, in the folder {dest}.")
                return dest
    sys.exit(f"Could not push to {branch} after {TRIES} tries.")


def main():
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("src")
    p.add_argument("--remote", required=True)
    p.add_argument("--branch", default="measure-runs")
    p.add_argument("--name", required=True)
    p.add_argument("--message", default="")
    a = p.parse_args()
    share(a.src, a.remote, a.branch, a.name, a.message or f"Runs of {a.name}")


if __name__ == "__main__":
    main()
