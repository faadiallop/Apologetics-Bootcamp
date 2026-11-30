#!/usr/bin/env python3
"""Find real trainees' names in text, knowing them only as salted hashes.

The repo is public, so the names themselves are never written here (measure/PLAN.md,
section 3B, "Privacy"). The author makes the hashes on his own machine from the site's
list of users, and keeps them in the CI secret NAME_HASHES:

    curl -s -H "Authorization: Bearer $OWNER_TOKEN" \\
        https://bootcamp-site.bootcamp-site.workers.dev/api/admin/users \\
      | python3 measure/names.py make \\
      | gh secret set NAME_HASHES --env privacy --repo faadiallop/Apologetics-Bootcamp

`make` reads that list on standard input and prints the secret's value; it writes
nothing to disk and never sees the owner token. measure/gate.py reads the secret from
the environment variable NAME_HASHES and holds a change whose added lines contain a
name on the list.

A name matches only whole, as the site lists it (words in order, ignoring case,
accents and punctuation), so a first name alone does not match a full name. Text in
brackets after a name, such as "Sam (from church)", is not part of it.
Standard library only.
"""
import argparse
import hashlib
import hmac
import json
import os
import re
import secrets
import sys
import unicodedata

ENV = "NAME_HASHES"
DIGITS = 16  # hex digits kept of each hash: 64 bits, ample for a list of hundreds
MAX_WORDS = 5  # the longest name, in words, that is looked for
SKIP = {"owner (you)", "site round"}  # the owner's own row, and the site round's invites
WORD = re.compile(r"[^\W\d_]+(?:'[^\W\d_]+)*")
BRACKETS = re.compile(r"\([^)]*\)|\[[^\]]*\]")


def words(text):
    """The words of a text, in lower case, with accents and a possessive 's removed."""
    text = unicodedata.normalize("NFKD", text.replace("’", "'"))
    text = "".join(c for c in text if not unicodedata.combining(c)).casefold()
    return [w[:-2] if w.endswith("'s") else w for w in WORD.findall(text)]


def digest(salt, phrase):
    return hmac.new(salt.encode(), phrase.encode(), hashlib.sha256).hexdigest()[:DIGITS]


def make(names, salt=None):
    """The secret's value for a list of names: a fresh salt and one hash per name."""
    salt = salt or secrets.token_hex(16)
    hashes = set()
    for name in names:
        if name.strip().casefold() in SKIP:
            continue
        w = words(BRACKETS.sub(" ", name))
        if w:
            hashes.add(digest(salt, " ".join(w[:MAX_WORDS])))
    return {"salt": salt, "hashes": sorted(hashes)}


def load(value=None):
    """The secret as (salt, set of hashes), or None when it is not set."""
    value = os.environ.get(ENV, "") if value is None else value
    if not value.strip():
        return None
    data = json.loads(value)
    return data["salt"], set(data["hashes"])


def has_name(line, secret):
    """True when some run of words in the line is a name on the list. Never says which."""
    salt, hashes = secret
    w = words(line)
    for i in range(len(w)):
        for n in range(1, min(MAX_WORDS, len(w) - i) + 1):
            if digest(salt, " ".join(w[i:i + n])) in hashes:
                return True
    return False


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("make", help="read GET /api/admin/users on standard input; print the secret's value")
    args = parser.parse_args()
    if args.cmd == "make":
        users = json.load(sys.stdin.buffer).get("users")  # bytes, read as UTF-8 whatever the system's encoding
        if not isinstance(users, list):
            sys.exit("Expected the site's list of users, {\"users\": [...]}; was the owner token right?")
        secret = make(u.get("name", "") for u in users if u.get("id") != "owner")
        print(json.dumps(secret, separators=(",", ":")))
        print(f"{len(secret['hashes'])} names hashed.", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
