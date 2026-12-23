"""The files whose words a trainee hears: the `teaching` list of .github/workflows/mason-digest.yml, read from
there so that the digest, the doctrine check (standing.py) and the release (release.py) go by one list."""
import fnmatch
import os
import re

CALLER = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".github", "workflows", "mason-digest.yml")


def listed(name, text=None):
    """The globs of one of the digest's lists."""
    if text is None:
        with open(CALLER, encoding="utf-8") as f:
            text = f.read()
    block = re.search(r"(?m)^      %s: \|\n((?:        .+\n)+)" % name, text)
    return block.group(1).split()


def among(paths):
    """Those of the paths that hold teaching."""
    globs = listed("teaching")
    def hit(path, patterns):
        return any(fnmatch.fnmatchcase(path, g) for g in patterns)
    return [p for p in paths if hit(p, [g for g in globs if g[0] != "!"]) and not hit(p, [g[1:] for g in globs if g[0] == "!"])]
