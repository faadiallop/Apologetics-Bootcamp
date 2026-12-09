"""The Spanish Bible text the coach quotes when he trains in Spanish.

Used by measure/checks.py. `python3 measure/checks.py --scripture` writes the
files in skills/apologetics-boot-camp/scripture/, and the spanish-scripture check
fails when they no longer hold, word for word, every verse the materials cite.

The translation is set here alone (SOURCE), so it can be swapped: point SOURCE at
another public-domain text, run --scripture, and change the one line of SKILL.md
that names the translation. Standard library only.
"""
import glob
import hashlib
import io
import os
import re
import urllib.request
import zipfile

import checks

# One fixed copy of a public-domain Reina-Valera 1909, verified by checksum so
# the text cannot change unnoticed. eBible.org's source files are dated 10 Aug 2015.
# The checksum covers the books' text files only (see books_sha256): eBible.org
# regenerates the zip from time to time (30 Oct and 8 Dec 2026), changing only its
# copyright page and signature, which would otherwise fail the check with no verse changed.
SOURCE = {
    "name": "Reina-Valera 1909",
    "url": "https://ebible.org/Scriptures/spaRV1909_usfm.zip",
    "books_sha256": "11c20f99beae4f2d2630f114027de6ecc44c9cd331e682ce885aa8739d01c718",
    "cache": os.path.join(checks.HERE, ".cache", "spaRV1909_usfm.zip"),
}
OUT = os.path.join(checks.SKILL, "scripture")

# The USFM book codes, in the order of checks.BOOKS.
CODES = ("GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO "
         "ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT "
         "MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE "
         "2PE 1JN 2JN 3JN JUD REV").split()

GROUPS = ["islam", "jehovahs-witnesses", "jewish-people", "atheism", "icon-veneration"]
SHARED = ["SKILL.md", "sops/00-overview-and-template.md",
          "sops/01-methodology-questioning-them-to-death.md",
          "sops/20-response-bank.md", "sops/21-training-plans.md"]


def group_files(group):
    """A group's own materials: its SOP, its bank, its plan and its fixed pieces."""
    sop = glob.glob(os.path.join(checks.SOPS, f"1?-{group}.md"))
    return [os.path.relpath(p, checks.SKILL) for p in sop] + [
        f"sops/20-response-bank-{group}.md", f"sops/21-training-plans-{group}.md", f"fixed/{group}.md"]


# ---------------------------------------------------------------- the source text

def clean(line):
    line = re.sub(r"\\f .*?\\f\*", "", line)                 # footnotes
    line = re.sub(r'\|[a-z]+="[^"]*"', "", line)            # word attributes
    line = re.sub(r"\\\+?[a-z0-9]+\*?", " ", line)           # markers, keeping their words
    line = re.sub(r"\s+", " ", line).strip()
    line = re.sub(r" ([,.;:!?)»])", r"\1", line)
    return re.sub(r"([¿¡(«]) ", r"\1", line)


def books_sha256(data):
    """The checksum of the zip's books: each .usfm file's name and bytes, in name order."""
    h = hashlib.sha256()
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        for name in sorted(n for n in z.namelist() if n.endswith(".usfm")):
            h.update(name.encode() + b"\0" + z.read(name) + b"\0")
    return h.hexdigest()


def load():
    """{book: {"name": Spanish name, chapter: {verse: text}}} for the 66 books."""
    path = SOURCE["cache"]
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        # The site refuses Python's own name for itself, so give a plain one.
        req = urllib.request.Request(SOURCE["url"], headers={"User-Agent": "bootcamp-checks"})
        with urllib.request.urlopen(req, timeout=120) as resp:
            data = resp.read()
        with open(path, "wb") as f:
            f.write(data)
    with open(path, "rb") as f:
        data = f.read()
    if books_sha256(data) != SOURCE["books_sha256"]:
        raise ValueError(f"the Spanish text at {path} does not match its checksum")
    bible = {}
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        for name in z.namelist():
            if not name.endswith(".usfm"):
                continue
            text = z.read(name).decode("utf-8-sig")
            code = re.search(r"^\\id (\S+)", text, re.M).group(1)
            if code not in CODES:
                continue
            book = {"name": re.search(r"^\\h\s+(.+?)\s*$", text, re.M).group(1)}
            chapter = verse = None
            for line in text.splitlines():
                m = re.match(r"\\c (\d+)", line)
                if m:
                    chapter, verse = int(m.group(1)), None
                    book[chapter] = {}
                    continue
                m = re.match(r"\\v (\d+)\s*(.*)", line)
                if m:
                    verse = int(m.group(1))
                    book[chapter][verse] = clean(m.group(2))
                elif verse and not line.startswith(("\\c", "\\id", "\\h", "\\toc", "\\mt")):
                    book[chapter][verse] = (book[chapter][verse] + " " + clean(line)).strip()
            # Each book's first word is printed in capitals ("EN el principio").
            first = book[1][1].split(" ", 1)
            if len(first[0]) > 1 and first[0].isupper():
                book[1][1] = " ".join([first[0].capitalize()] + first[1:])
            bible[checks.BOOKS[CODES.index(code)][0]] = book
    if len(bible) != 66:
        raise ValueError("the Spanish text does not hold 66 books")
    return bible


# ---------------------------------------------------------------- the verses cited

def expand(book, text, bible):
    """Every (chapter, verse) a reference covers, ranges in full. A whole
    chapter is left out: the files hold only the verses cited by number."""
    single = book in checks.ONE_CHAPTER
    for part in re.split(r";\s*", text):
        m = re.fullmatch(r"(\d+):(\d+)[–-](\d+):(\d+)", part)
        if m:
            c1, v1, c2, v2 = map(int, m.groups())
            for c in range(c1, c2 + 1):
                last = max(bible[book].get(c, {0: ""})) if c < c2 else v2
                for v in range(v1 if c == c1 else 1, last + 1):
                    yield c, v
            continue
        if ":" in part:
            chapter, verses = part.split(":", 1)
        elif single:
            chapter, verses = "1", part
        else:
            continue
        for piece in re.split(r",\s*", verses):
            ends = [int(x) for x in re.split(r"[–-]", piece)]
            for v in range(ends[0], ends[-1] + 1):
                yield int(chapter), v


def cited(names, bible):
    found = set()
    for name in names:
        # Split on "/" so the name joins a long Windows path, where "/" is no separator.
        path = os.path.join(checks.SKILL, *re.split(r"[\\/]", name))
        if not os.path.exists(path):
            continue
        text = checks.read_prose(path)
        for m in checks.REF_RE.finditer(text):
            book = checks.BOOK_NAMES[m.group("book")]
            found.update((book, c, v) for c, v in expand(book, m.group("list"), bible))
    return found


def order(ref):
    return ([b for b, _ in checks.BOOKS].index(ref[0]), ref[1], ref[2])


def render(title, sources, refs, bible):
    lines = [f"# {title}", "",
             f"The {SOURCE['name']}'s text of every verse that {sources} cite by number, "
             "for training in Spanish. Quote these words exactly. Each line gives the reference "
             "as the materials write it, then in Spanish.", "",
             "Written by `python3 measure/checks.py --scripture`. Don't change it by hand.", ""]
    missing = []
    for book, c, v in sorted(refs, key=order):
        text = bible[book].get(c, {}).get(v)
        if text is None:
            missing.append(f"{book} {c}:{v}")
            continue
        lines.append(f"- {book} {c}:{v} ({bible[book]['name']} {c}:{v}): {text}")
    return "\n".join(lines) + "\n", missing


def files(bible):
    """{path: (text, [references the Spanish text lacks])} for every file in OUT."""
    shared = cited(SHARED, bible)
    out = {"es.md": render("La Escritura en español: the shared materials",
                           "the skill and the shared materials", shared, bible)}
    for group in GROUPS:
        own = cited(group_files(group), bible) - shared
        out[f"es-{group}.md"] = render(f"La Escritura en español: {group}",
                                       "this group's own materials", own, bible)
    return {os.path.join(OUT, name): value for name, value in out.items()}


def write(bible):
    os.makedirs(OUT, exist_ok=True)
    for path, (text, _) in files(bible).items():
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)


def check(report, bible):
    stale, missing, total = [], [], 0
    for path, (text, lacks) in files(bible).items():
        total += text.count("\n- ")
        missing += [f"{os.path.basename(path)}: {r}" for r in lacks]
        if not os.path.exists(path) or checks.read(path) != text:
            stale.append(checks.rel(path))
    report.add("FAIL" if stale else "PASS", "spanish-scripture",
               f"{total} verses in Spanish, word for word from the {SOURCE['name']}" if not stale
               else "out of date with the materials or the text; run python3 measure/checks.py --scripture",
               stale)
    if missing:
        report.add("INSPECT", "spanish-scripture",
                   f"cited, but not in the {SOURCE['name']} under that number", missing)
