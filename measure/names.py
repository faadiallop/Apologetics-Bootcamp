#!/usr/bin/env python3
"""Find real trainees' names in text, knowing them only as salted hashes.

The repo is public, so the names themselves are never written here (measure/PLAN.md,
section 3B, "Privacy"). The site gives them only as salted hashes, at GET
/api/name-hashes, opened by a token of its own (NAMES_TOKEN) that can do nothing else.
The privacy check (.github/workflows/privacy.yml) asks the site each time it runs and
puts the answer in the environment variable NAME_HASHES, so nothing is kept and the
owner runs nothing when he invites someone. measure/gate.py reads it from there and
holds a change whose added lines contain a name on the list.

A name matches only whole, as the site lists it (words in order, ignoring case,
accents and punctuation), so a first name alone does not match a full name. Text in
brackets after a name, such as "Sam (from church)", is not part of it.

The site hashes names in site/src/names.ts, and this file hashes the text it reads, so
the two must split and hash words alike: measure/name-vector.json is one test vector
that both meet. Change them together.
Standard library only.
"""
import hashlib
import hmac
import json
import os
import re
import secrets
import unicodedata

ENV = "NAME_HASHES"
DIGITS = 16  # hex digits kept of each hash: 64 bits, ample for a list of hundreds
MAX_WORDS = 5  # the longest name, in words, that is looked for
SKIP = {"owner (you)", "site round"}  # the owner's own row, and the site round's invites
TOKEN = re.compile(r"[^\s']+(?:'[^\s']+)*")
BRACKETS = re.compile(r"\([^)]*\)|\[[^\]]*\]")


def words(text):
    """The words of a text, in lower case, with accents and a possessive 's removed.

    A word is a run of letters (Unicode category L), joined by single apostrophes, as
    /\p{L}+(?:'\p{L}+)*/u finds them in site/src/names.ts.
    """
    text = unicodedata.normalize("NFKD", text.replace("’", "'"))
    text = "".join(c for c in text if not unicodedata.category(c).startswith("M")).lower()
    text = "".join(c if c == "'" or unicodedata.category(c).startswith("L") else " " for c in text)
    return [w[:-2] if w.endswith("'s") else w for w in TOKEN.findall(text)]


def digest(salt, phrase):
    return hmac.new(salt.encode(), phrase.encode(), hashlib.sha256).hexdigest()[:DIGITS]


def make(names, salt=None):
    """What the site gives for a list of names: a salt (fresh unless given) and one hash per name."""
    salt = salt or secrets.token_hex(16)
    hashes = set()
    for name in names:
        if name.strip().lower() in SKIP:
            continue
        w = words(BRACKETS.sub(" ", name))
        if w:
            hashes.add(digest(salt, " ".join(w[:MAX_WORDS])))
    return {"salt": salt, "hashes": sorted(hashes)}


def load(value=None):
    """The site's answer as (salt, set of hashes), or None when there is none."""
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
