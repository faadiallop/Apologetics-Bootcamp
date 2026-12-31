"""The other six readers, taken from al-Nashr, and a check on the taking.

    python3 phase2.py grades/phase2/farsh-A.json

al-Nashr says who reads what for all ten readers. For the four already read
from the printed texts, what it says must agree with the texts, so they test
every item taken from it.
"""
import json
import re
import sys

from compare import TRANSMISSIONS, core, load
from fetch import CACHE, HERE, books

FARSH = HERE / "grades" / "phase2"
SIX = ("ibnamir", "hamza", "kisai", "abujafar", "yaqub", "khalaf")

NARRATORS = {
    "nafi": ("qalun", "warsh"), "ibnkathir": ("bazzi", "qunbul"),
    "abuamr": ("duri", "susi"), "ibnamir": ("hisham", "ibndhakwan"),
    "asim": ("hafs", "shuba"), "hamza": ("khalaf", "khallad"),
    "kisai": ("abulharith", "duri"), "abujafar": ("ibnwardan", "ibnjammaz"),
    "yaqub": ("ruways", "rawh"), "khalaf": ("ishaq", "idris"),
}
# The four done readers' narrators, by the name of their printed text.
DONE = {name: (reader, narrator)
        for reader, pair in NARRATORS.items() for narrator in pair
        for name in TRANSMISSIONS
        if reader in ("nafi", "ibnkathir", "abuamr", "asim") and narrator == name}


def sides(item):
    """{(reader, narrator): index of the reading}; fails unless all ten, once."""
    out = {}
    for i, reading in enumerate(item["readings"]):
        for who in reading["readers"]:
            reader, _, narrator = who.partition("/")
            if reader not in NARRATORS or narrator and narrator not in NARRATORS[reader]:
                raise ValueError(f"unknown reader {who}")
            for n in [narrator] if narrator else NARRATORS[reader]:
                if (reader, n) in out:
                    raise ValueError(f"{who} named twice")
                out[reader, n] = i
    missing = [f"{r}/{n}" for r, pair in NARRATORS.items() for n in pair if (r, n) not in out]
    if missing:
        raise ValueError(f"not named: {missing}")
    return out


def items():
    """Every item taken from al-Nashr, numbered by its file: A1, A2, ..."""
    for path in sorted(FARSH.glob("farsh-*.json")):
        for n, item in enumerate(json.loads(path.read_text(encoding="utf-8"))["items"], 1):
            yield f"{path.stem[-1]}{n}", item


def six_differ(said):
    hafs = said["asim", "hafs"]
    return any(said[reader, n] != hafs for reader in SIX for n in NARRATORS[reader])


def printed():
    """The places found by comparing the printed texts, and a way to find one."""
    places = {f"{r['sura']}:{r['verse']}:{r['word_index']}": r
              for r in json.loads((CACHE / "all-places.json").read_text(encoding="utf-8"))}

    def find(place):
        sura, verse, word = map(int, place.split(":"))
        for w in (word, word - 1, word - 2):
            r = places.get(f"{sura}:{verse}:{w}")
            if r and len(r["readings"]["hafs"].split()) > word - w:
                return f"{sura}:{verse}:{w}"
        return None

    return places, find


def needed():
    """[(id, item, places)] that only the other six make worth grading.

    Either the four done readers agree there and the six differ, or the six
    bring a form that none of the four reads.
    """
    places, find = printed()
    out = []
    for number, item in items():
        said = sides(item)
        done = {said[key] for key in DONE.values()}
        third = bool({said[reader, n] for reader in SIX for n in NARRATORS[reader]} - done)
        wanted = []
        for place in item["places"]:
            key = find(place)
            if key is None or places[key]["class"] == "sound":
                if six_differ(said):
                    wanted.append(place)
            elif third:
                wanted.append(key)
        if wanted:
            out.append((number, item, list(dict.fromkeys(wanted))))
    return out


def dossiers(per_batch=52, size_cap=130_000):
    from build import read_gradings, sorted_entries
    from dossier import Books

    works = Books()
    places, _ = printed()
    entries, _ = read_gradings()
    entries += sorted_entries(places)
    graded = {p: e for e in entries for p in e["places"]}
    todo = sorted(needed(), key=lambda t: tuple(map(int, t[2][0].split(":"))))
    out = CACHE / "dossiers6"
    out.mkdir(exist_ok=True)
    texts = []
    for number, item, wanted in todo:
        sura, verse, word = map(int, wanted[0].split(":"))
        lines = [f"## Item {number}", "Places: " + " ".join(wanted),
                 f"Hafs word: {item['hafs']}",
                 "Readings: " + " | ".join(
                     f"{r['arabic']} [{', '.join(r['readers'])}] {r['english']}" for r in item["readings"]),
                 f"al-Nashr as taken: {item['quote']}"]
        if item.get("note"):
            lines.append(f"Note from the taking: {item['note']}")
        for p in wanted[:4]:
            if p in graded and graded[p]["grade"] != "D":
                e = graded[p]
                lines.append(f"Already graded at {p} for the four: {e['grade']}, {e['title']}: " + " | ".join(
                    f"{r['arabic']} [{', '.join(r['transmissions'])}]" for r in e["readings"]))
        lines.append(f"Hafs verse {sura}:{verse}: {' '.join(works.verse(sura, verse))}")
        record = {"sura": sura, "verse": verse, "word_index": word}
        passages = works.passages(record)
        passages.pop("al-Nashr", None)
        lines += [f"**{name}:** {text[:1800]}" for name, text in passages.items()]
        texts.append("\n".join(lines) + "\n")
    batch, size, count = [], 0, 0
    for text in texts + [None]:
        if batch and (text is None or len(batch) >= per_batch or size + len(text) > size_cap):
            count += 1
            (out / f"batch-{count:02}.md").write_text("\n".join(batch), encoding="utf-8")
            batch, size = [], 0
        if text:
            batch.append(text)
            size += len(text)
    print(len(todo), "items in", count, "batches")


def check_grades(path):
    """Check one file of phase 2 gradings against its dossier."""
    from build import GRADES, TESTS, Sources

    number = re.search(r"grade-(\d+)", path)[1]
    dossier = (CACHE / "dossiers6" / f"batch-{number}.md").read_text(encoding="utf-8")
    wanted = {n: ps.split() for n, ps in re.findall(r"^## Item (\S+)\nPlaces: (.*)$", dossier, re.M)}
    data = json.loads(open(path, encoding="utf-8").read())
    sources, wrong, given = Sources(), [], {}
    for entry in data["entries"]:
        where = f"{entry.get('item')} {(entry.get('places') or ['?'])[0]}"
        lacking = [f for f in ("item", "places", "title", "category", "readings", "grade", "reason", "confidence")
                   if not entry.get(f)]
        if lacking:
            wrong.append(f"{where}: no {lacking}")
            continue
        if entry["grade"] not in GRADES or entry["confidence"] not in ("high", "medium", "low"):
            wrong.append(f"{where}: unknown grade or confidence")
        if entry["category"] not in ("meaning", "grammar", "spelling", "sound"):
            wrong.append(f"{where}: unknown category")
        try:
            sides(entry)
        except ValueError as error:
            wrong.append(f"{where}: {error}")
        if entry["category"] in ("meaning", "grammar") and entry["grade"] != "D":
            if not entry.get("muslim_answer") or entry.get("hits") is None:
                wrong.append(f"{where}: needs hits and the Muslim answer")
            if set(entry.get("hits") or {}) - set(TESTS[1:]):
                wrong.append(f"{where}: unknown tests")
        for q in filter(None, [entry.get("muslim_answer"), *entry.get("other_quotes", [])]):
            try:
                sources.find(q["source"], q["quote"])
            except (ValueError, KeyError, OSError) as error:
                wrong.append(f"{where}: {error}")
    # One entry may judge one sentence's items together, across two batches.
    for other in (FARSH.glob("grade-*.json")):
        for entry in json.loads(other.read_text(encoding="utf-8"))["entries"]:
            for item in entry.get("item", "").split():
                given.setdefault(item, set()).update(set(entry["places"]) & set(wanted.get(item, [])))
    wrong += [f"{item}: places given {sorted(given.get(item, []))}, wanted {places_wanted}"
              for item, places_wanted in wanted.items()
              if given.get(item, set()) != set(places_wanted)]
    for c in data.get("companion_readings", []):
        try:
            sources.find(c["source"], c["quote"])
        except (ValueError, KeyError, OSError) as error:
            wrong.append(f"companion {c.get('place')}: {error}")
    return wrong


def check(path):
    """(errors, warnings) for one file of items."""
    from build import Sources

    books()
    sources = Sources()
    verses = {}
    for sura, verse, word in load("hafs"):
        verses.setdefault((sura, verse), []).append(word)
    places = {f"{r['sura']}:{r['verse']}:{r['word_index']}": r
              for r in json.loads((CACHE / "all-places.json").read_text(encoding="utf-8"))}
    errors, warnings = [], []
    for item in json.loads(open(path, encoding="utf-8").read())["items"]:
        name = " ".join(item["places"][:3])
        try:
            said = sides(item)
            sources.find("books/nashr.txt", item["quote"])
        except ValueError as error:
            errors.append(f"{name}: {error}")
            continue
        for place in item["places"]:
            sura, verse, word = map(int, place.split(":"))
            words = verses.get((sura, verse), [])
            if not 1 <= word <= len(words):
                errors.append(f"{place}: no such word")
                continue
            if core(item["hafs"].split()[0])[1:-1] not in core(" ".join(words[word - 1:word + 1])):
                errors.append(f"{place}: the Hafs word there is {words[word - 1]}, not {item['hafs']}")
                continue
            # A place may sit inside a longer span of the printed comparison.
            record = places.get(place) or next(
                (places[f"{sura}:{verse}:{w}"] for w in (word - 1, word - 2)
                 if f"{sura}:{verse}:{w}" in places
                 and len(places[f"{sura}:{verse}:{w}"]["readings"]["hafs"].split()) > word - w), None)
            differs = {n for n, c in record["against_hafs"].items() if c == "word"} if record else set()
            apart = {n for n, key in DONE.items() if said[key] != said["asim", "hafs"]}
            if item["kind"] == "word" and apart != differs:
                warnings.append(f"{place} {item['hafs']}: al-Nashr as taken sets {sorted(apart) or 'none'} "
                                f"against Hafs, the texts set {sorted(differs) or 'none'}")
    return errors, warnings


if __name__ == "__main__":
    if sys.argv[1] == "--dossiers":
        dossiers()
        sys.exit(0)
    if sys.argv[1] == "--check-grades":
        problems = check_grades(sys.argv[2])
        print("\n".join(problems) or "all good")
        sys.exit(bool(problems))
    errors, warnings = check(sys.argv[1])
    for line in errors:
        print("ERROR", line)
    for line in warnings:
        print("warning", line)
    print(f"{len(errors)} errors, {len(warnings)} warnings")
    sys.exit(1 if errors else 0)
