"""Build the database and the CSV files from the comparison and the gradings.

Every Arabic quote is checked against the work it cites before anything is
written, and its page number is read from that work.

    python3 build.py
"""
import csv
import json
import pathlib
import re
import sqlite3

from clusters import all_places, clusters, key, place as place_of
from compare import TRANSMISSIONS, core, load, rasm
from dossier import triage
from fetch import CACHE, books, sura_3
from phase2 import DONE, NARRATORS, SIX, items, needed, printed, sides

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE / "data"
GRADES = ["A", "B", "C", "open", "D"]
TESTS = ["skeleton", "context", "one_speech", "speaker", "opposites",
         "god", "escape_hatch", "chain", "hearer"]
WORKS = {
    "tabari": "al-Tabari, Jami al-Bayan",
    "baghawi": "al-Baghawi, Maalim al-Tanzil",
    "nashr": "Ibn al-Jazari, al-Nashr",
    "hujja": "Ibn Khalawayh, al-Hujja",
    "sabca": "Ibn Mujahid, al-Sabca",
    "taysir": "al-Dani, al-Taysir",
}

SCHEMA = """
CREATE TABLE transmission (id TEXT PRIMARY KEY NOT NULL, reader TEXT NOT NULL) STRICT;
CREATE TABLE teaching (id INTEGER PRIMARY KEY, short TEXT NOT NULL, teaching TEXT NOT NULL, note TEXT) STRICT;
CREATE TABLE entry (
    id INTEGER PRIMARY KEY, sura INTEGER NOT NULL, title TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('meaning','grammar','spelling','sound')),
    grade TEXT NOT NULL CHECK (grade IN ('A','B','C','D','open')),
    grade_before_skeptic TEXT CHECK (grade_before_skeptic IN ('A','B','C','D','open')),
    reason TEXT NOT NULL, confidence TEXT NOT NULL CHECK (confidence IN ('high','medium','low')),
    muslim_case TEXT) STRICT;
CREATE TABLE difference (
    id INTEGER PRIMARY KEY, sura INTEGER NOT NULL, verse INTEGER NOT NULL, word INTEGER NOT NULL,
    source TEXT NOT NULL CHECK (source IN ('texts','al-Nashr')),  -- what showed it
    class TEXT NOT NULL CHECK (class IN ('word','spelling','sound')),
    rasm_differs INTEGER NOT NULL CHECK (rasm_differs IN (0,1)),
    grade TEXT CHECK (grade IN ('A','B','C','D','open')),  -- the worst of its entries; NULL: not graded
    UNIQUE (sura, verse, word)) STRICT;
CREATE TABLE difference_entry (
    difference_id INTEGER NOT NULL REFERENCES difference(id), entry_id INTEGER NOT NULL REFERENCES entry(id),
    PRIMARY KEY (difference_id, entry_id)) STRICT;
CREATE TABLE reading (
    difference_id INTEGER NOT NULL REFERENCES difference(id),
    transmission TEXT NOT NULL REFERENCES transmission(id),
    arabic TEXT,  -- kept only where the class is word or spelling
    differs_from_hafs TEXT CHECK (differs_from_hafs IN ('word','spelling','sound')),
    PRIMARY KEY (difference_id, transmission)) STRICT;
CREATE TABLE entry_reading (
    entry_id INTEGER NOT NULL REFERENCES entry(id), arabic TEXT NOT NULL,
    transmissions TEXT NOT NULL, english TEXT NOT NULL) STRICT;
CREATE TABLE entry_teaching (
    entry_id INTEGER NOT NULL REFERENCES entry(id), teaching_id INTEGER NOT NULL REFERENCES teaching(id),
    PRIMARY KEY (entry_id, teaching_id)) STRICT;
CREATE TABLE entry_test (
    entry_id INTEGER NOT NULL REFERENCES entry(id), test TEXT NOT NULL,
    hit INTEGER NOT NULL CHECK (hit IN (0,1)), note TEXT NOT NULL,
    PRIMARY KEY (entry_id, test)) STRICT;
CREATE TABLE quote (
    entry_id INTEGER REFERENCES entry(id), teaching_id INTEGER REFERENCES teaching(id),
    role TEXT NOT NULL CHECK (role IN ('muslim_answer','other','skeptic','teaching','al_nashr')),
    arabic TEXT NOT NULL, work TEXT NOT NULL, page TEXT NOT NULL,
    english TEXT NOT NULL, shows TEXT) STRICT;
CREATE TABLE pattern (
    id INTEGER PRIMARY KEY, title TEXT NOT NULL,
    strength TEXT NOT NULL CHECK (strength IN ('strong','moderate','weak')),
    clash TEXT NOT NULL, best_muslim_answer TEXT NOT NULL, tested TEXT NOT NULL) STRICT;
CREATE TABLE pattern_claim (
    pattern_id INTEGER NOT NULL REFERENCES pattern(id), side TEXT NOT NULL CHECK (side IN ('a','b')),
    who TEXT NOT NULL, arabic TEXT NOT NULL, work TEXT NOT NULL, page TEXT NOT NULL,
    english TEXT NOT NULL, PRIMARY KEY (pattern_id, side)) STRICT;
CREATE TABLE pattern_place (
    pattern_id INTEGER NOT NULL REFERENCES pattern(id), place TEXT NOT NULL,
    PRIMARY KEY (pattern_id, place)) STRICT;
CREATE TABLE companion_reading (
    place TEXT NOT NULL, who TEXT NOT NULL, arabic TEXT NOT NULL, work TEXT NOT NULL,
    page TEXT NOT NULL, english TEXT NOT NULL) STRICT;
CREATE INDEX difference_entry_entry ON difference_entry(entry_id);
CREATE INDEX difference_grade ON difference(grade);
CREATE INDEX entry_grade ON entry(grade);
CREATE INDEX entry_teaching_teaching ON entry_teaching(teaching_id);
CREATE INDEX entry_test_test ON entry_test(test, hit);
CREATE INDEX quote_entry ON quote(entry_id);
CREATE INDEX quote_teaching ON quote(teaching_id);
CREATE VIEW graded AS
    SELECT d.sura, d.verse, d.word, e.grade, e.category, e.title, e.reason, e.confidence, e.id AS entry_id
    FROM difference d
    JOIN difference_entry l ON l.difference_id = d.id
    JOIN entry e ON e.id = l.entry_id;
"""

MARKS = re.compile(r"PageEndV\d+P\d+|PageV\d+P\d+|\bms\d+\b|~~|^###[ |]*|^# ", re.M)


class Sources:
    """The cited works, with wrap and page marks removed for searching."""

    def __init__(self):
        self.cache = {}

    def _load(self, name):
        if name not in self.cache:
            path = CACHE / name
            text = path.read_text(encoding="utf-8")
            flat, pages, at = [], [], 0
            for piece in re.split(r"(PageV\d+P\d+)", text):
                if re.fullmatch(r"PageV\d+P\d+", piece):
                    pages.append((at, piece[4:]))
                    continue
                clean = " ".join(MARKS.sub(" ", piece).split())
                if clean:
                    flat.append(clean)
                    at += len(clean) + 1
            self.cache[name] = (" ".join(flat), pages)
        return self.cache[name]

    def find(self, name, quote):
        """(work, page) of a quote; fails if the work does not contain it."""
        flat, pages = self._load(name)
        wanted = " ".join(MARKS.sub(" ", quote).split())
        at = flat.find(wanted)
        if at < 0 or len(wanted) < 8:
            raise ValueError(f"quote not found in {name}: {quote}")
        page = next((p for where, p in pages if where >= at + len(wanted) - 1), "?")
        stem = pathlib.PurePath(name).stem.split("-")[0]
        return WORKS[stem], page


def read_gradings():
    """Every graded entry and companion reading, with the skeptic's rulings applied."""
    entries, companions = [], []
    grades = HERE / "grades"
    for path in sorted([*grades.glob("surah-*-[a-z].json"), *grades.glob("batch-*.json")]):
        data = json.loads(path.read_text(encoding="utf-8"))
        for entry in data["entries"]:
            entry["file"] = path.name
        entries += data["entries"]
        companions += data.get("companion_readings", [])
    by_place = {p: e for e in entries for p in e["places"]}
    for skeptic in sorted(grades.glob("*skeptic*.json")):
        for ruling in json.loads(skeptic.read_text(encoding="utf-8"))["rulings"]:
            entry = by_place[ruling["place"]]
            if entry["grade"] != ruling["grade_before"]:
                raise ValueError(f"skeptic ruling for {ruling['place']} does not match the grade given")
            apply_ruling(entry, ruling)
    return entries, companions


def as_transmissions(readers):
    """al-Nashr's reader names as the database names them: the four done
    readers by their printed texts, the other six by reader or narrator."""
    out = []
    for who in readers:
        reader, _, narrator = who.partition("/")
        if reader in SIX:
            out.append(who)
        else:
            out += [n for n, key in DONE.items()
                    if key[0] == reader and narrator in ("", key[1])]
    return out


def read_six():
    """The gradings of what only the other six bring, with rulings applied."""
    entries, companions = [], []
    for path in sorted((HERE / "grades" / "phase2").glob("grade-*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        for entry in data["entries"]:
            entry.update(file=path.name, six=True)
            sides(entry)  # fails unless all ten readers are named, each once
            if entry["grade"] not in GRADES or set(entry.get("hits") or {}) - set(TESTS[1:]):
                raise ValueError(f"{path.name} {entry['item']}: unknown grade or test")
            for r in entry["readings"]:
                r["transmissions"] = as_transmissions(r["readers"])
        entries += data["entries"]
        companions += data.get("companion_readings", [])
    skeptic = HERE / "grades" / "phase2" / "skeptic.json"
    if skeptic.exists():
        for ruling in json.loads(skeptic.read_text(encoding="utf-8"))["rulings"]:
            hit = [e for e in entries if ruling["place"] in e["places"]
                   and e["grade"] == ruling["grade_before"] and not e.get("ruled")]
            if not hit:
                raise ValueError(f"skeptic ruling for {ruling['place']} matches no entry")
            apply_ruling(hit[0], ruling)
    return entries, companions


def apply_ruling(entry, ruling):
    if GRADES.index(ruling["grade_after"]) < GRADES.index(ruling["grade_before"]):
        raise ValueError(f"skeptic raised a grade at {ruling['place']}")
    entry.update(grade_before=entry.get("grade_before", ruling["grade_before"]),
                 grade=ruling["grade_after"], reason=ruling["reason"],
                 confidence=ruling["confidence"], muslim_case=ruling.get("muslim_case"),
                 skeptic_quotes=ruling.get("quotes", []), ruled=True)


def join_six(entries, places, find):
    """What al-Nashr says each of the six reads, place by place, and their
    names added to the readings of the entries already graded."""
    at, joins, words = {}, {}, {}
    for number, item in items():
        said = sides(item)
        hafs = said["asim", "hafs"]
        names = {}  # (reading, reader): narrators
        for (reader, narrator), i in said.items():
            if reader in SIX:
                names.setdefault((i, reader), []).append(narrator)
        six = {(reader if len(narrators) == 2 else f"{reader}/{narrators[0]}"): i
               for (i, reader), narrators in names.items()}
        for p in item["places"]:
            key = find(p) or p
            if item["quote"] not in words.setdefault(key, []):
                words[key].append(item["quote"])
            here = at.setdefault(key, {})
            for who, i in six.items():
                form = item["readings"][i]["arabic"]
                differs = None if i == hafs else item["kind"]
                old = here.get(who)
                if old is None or differs and not old[1]:
                    here[who] = (form, differs)
                elif differs and form not in old[0]:
                    here[who] = (f"{old[0]} / {form}", differs)
                done = [n for n, k in DONE.items() if said[k] == i]
                if done:
                    joins.setdefault(key, {})[who] = done
    for entry in entries:
        added = [[] for _ in entry["readings"]]
        for p in entry["places"]:
            for who, done in joins.get(p, {}).items():
                shared = [len(set(done) & set(r["transmissions"])) for r in entry["readings"]]
                if max(shared) and who not in [w for side in added for w in side]:
                    added[shared.index(max(shared))].append(who)
        for reading, more in zip(entry["readings"], added):
            reading["transmissions"] = reading["transmissions"] + more
    return at, words


def sorted_entries(places):
    """One entry for each way each group of sound or spelling places was sorted."""
    lines, families = triage()
    found = clusters([r for r in places.values() if r["sura"] != 3])
    entries = []
    for number, group in enumerate(found):
        row = lines.get(number)
        if row is None or row["kind"] == "grade":
            continue
        family = families[row["family"]]
        shapes = {}
        for r in group:
            readings = {}
            for name in TRANSMISSIONS:
                readings.setdefault("".join(core(w) for w in r["readings"][name].split()), []).append(name)
            shapes.setdefault(tuple(map(tuple, readings.values())), []).append(r)
        for shape, records in shapes.items():
            entries.append({
                "places": [place_of(r) for r in records], "title": family["title"],
                "category": family["category"], "grade": "D", "reason": family["reason"],
                "confidence": "medium", "teachings": [], "file": "triage",
                "readings": [{"arabic": records[0]["readings"][names[0]], "transmissions": list(names),
                              "english": "The same words."} for names in shape]})
    return entries


def check_entry(entry, places, sources=None):
    """What is wrong with an entry, as a list of plain lines."""
    where = entry.get("places") or ["?"]
    where = f"{where[0]} ({len(where)} places)"
    wrong = []
    for field in ("places", "title", "category", "readings", "grade", "reason", "confidence"):
        if not entry.get(field):
            wrong.append(f"{where}: no {field}")
    if wrong:
        return wrong
    if entry["category"] not in ("meaning", "grammar", "spelling", "sound"):
        wrong.append(f"{where}: unknown category")
    if entry["grade"] not in GRADES or entry["confidence"] not in ("high", "medium", "low"):
        wrong.append(f"{where}: unknown grade or confidence")
    absent = [p for p in entry["places"] if p not in places or places[p]["class"] == "sound"]
    if absent:
        return wrong + [f"{where}: not word or spelling places: {absent}"]
    listed = [t for r in entry["readings"] for t in r["transmissions"]]
    if sorted(listed) != sorted(TRANSMISSIONS):
        wrong.append(f"{where}: readings must cover each transmission once")
        return wrong
    for reading in entry["readings"]:
        for p in entry["places"]:
            cores = {"".join(core(w) for w in places[p]["readings"][t].split())
                     for t in reading["transmissions"]}
            forms = {"".join(core(w) for w in f.split()) for f in reading["arabic"].split("/")}
            # One entry covers several places only if the same people differ at each.
            if len(entry["places"]) == 1 and not forms <= cores:
                wrong.append(f"{where}: {reading['arabic']} is not what these transmissions read")
    if len(entry["places"]) > 1:
        shapes = set()
        for p in entry["places"]:
            shapes.add(frozenset(
                frozenset(t for t in r["transmissions"]) for r in entry["readings"]
                if len({"".join(core(w) for w in places[p]["readings"][t].split())
                        for t in r["transmissions"]}) == 1))
        if len(shapes) > 1 and entry["grade"] != "D":
            wrong.append(f"{where}: different people differ at different places; split the entry")
    if entry["category"] in ("meaning", "grammar") and entry["grade"] != "D":
        if not entry.get("muslim_answer") or not (entry.get("hits") is not None or entry.get("tests")):
            wrong.append(f"{where}: needs hits (or tests) and the Muslim answer")
        unknown = set(entry.get("hits") or {}) - set(TESTS[1:])
        if unknown:
            wrong.append(f"{where}: unknown tests {unknown}")
    if sources:
        quotes = [entry.get("muslim_answer"), *entry.get("other_quotes", []), *entry.get("skeptic_quotes", [])]
        for q in filter(None, quotes):
            try:
                sources.find(q["source"], q["quote"])
            except (ValueError, KeyError, OSError) as error:
                wrong.append(f"{where}: {error}")
    return wrong


def check_batch(path):
    """Check one batch file against its dossier; returns the problems."""
    places = {place_of(r): r for r in all_places()}
    sources = Sources()
    number = re.search(r"batch-(\d+)", path.name)[1]
    dossier = (CACHE / "dossiers" / f"batch-{number}.md").read_text(encoding="utf-8")
    wanted = [p for line in re.findall(r"^Places: (.*)$", dossier, re.M) for p in line.split()]
    data = json.loads(path.read_text(encoding="utf-8"))
    wrong = [w for entry in data["entries"] for w in check_entry(entry, places, sources)]
    given = [p for entry in data["entries"] for p in entry.get("places", [])]
    wrong += [f"missing: {p}" for p in wanted if p not in given]
    wrong += [f"twice or not in this batch: {p}" for p in set(given)
              if given.count(p) > 1 or p not in wanted]
    for c in data.get("companion_readings", []):
        try:
            sources.find(c["source"], c["quote"])
        except (ValueError, KeyError, OSError) as error:
            wrong.append(f"companion {c.get('place')}: {error}")
    return wrong


def undotted_differ(entry):
    return len({"".join(rasm(w) for w in r["arabic"].split()) for r in entry["readings"]}) > 1


def add_quote(db, sources, q, role, entry_id=None, teaching_id=None):
    work, page = sources.find(q["source"], q["quote"])
    db.execute("INSERT INTO quote VALUES (?,?,?,?,?,?,?,?)",
               (entry_id, teaching_id, role, q["quote"], work, page, q["english"], q.get("shows")))
    return f"{q['quote']} ({work}, {page}) {q['english']}"


def add_patterns(db, sources):
    """Muslim defences that cannot both be true, as the skeptic left them."""
    path = HERE / "grades" / "patterns.json"
    for finding in json.loads(path.read_text(encoding="utf-8"))["findings"]:
        number = db.execute("INSERT INTO pattern (title, strength, clash, best_muslim_answer, tested) VALUES (?,?,?,?,?)",
                            (finding["title"], finding["strength"], finding["clash"], finding["escape"],
                             finding["skeptic"])).lastrowid
        for side in ("a", "b"):
            claim = finding[f"claim_{side}"]
            work, page = sources.find(claim["source"], claim["quote"])
            db.execute("INSERT INTO pattern_claim VALUES (?,?,?,?,?,?,?)",
                       (number, side, claim["who"], claim["quote"], work, page, claim["english"]))
        db.executemany("INSERT OR IGNORE INTO pattern_place VALUES (?,?)",
                       [(number, place) for place in finding["places"]])


def build():
    books()
    sura_3()
    sources = Sources()
    OUT.mkdir(exist_ok=True)
    database = OUT / "readings.db"
    database.unlink(missing_ok=True)
    db = sqlite3.connect(database)
    db.execute("PRAGMA foreign_keys = ON")
    db.executescript(SCHEMA)
    db.executemany("INSERT INTO transmission VALUES (?,?)",
                   [(name, reader) for name, (reader, _) in TRANSMISSIONS.items()]
                   + [(who, reader) for reader in SIX
                      for who in (reader, *(f"{reader}/{n}" for n in NARRATORS[reader]))])

    teachings = json.loads((HERE / "teachings.json").read_text(encoding="utf-8"))
    for t in teachings:
        db.execute("INSERT INTO teaching VALUES (?,?,?,?)", (t["id"], t["short"], t["teaching"], t.get("note")))
        for q in t["quotes"]:
            add_quote(db, sources, q, "teaching", teaching_id=t["id"])

    places = {place_of(r): r for r in all_places()}
    graded_rows, entry_of, problems = [], {}, []
    _, find = printed()
    entries, companions = read_gradings()
    entries += sorted_entries(places)
    for entry in entries:
        problems += check_entry(entry, places)
    given = [p for entry in entries for p in entry["places"]]
    problems += [f"graded twice: {p}" for p in set(given) if given.count(p) > 1]
    six_readings, nashr_words = join_six(entries, places, find)
    six, more = read_six()
    entries += six
    companions += more
    covered = {p for entry in six for p in entry["places"]}
    problems += [f"not graded: {p}" for _, _, wanted in needed() for p in wanted if p not in covered]
    missing = [p for p, r in places.items() if r["class"] != "sound" and p not in set(given)]
    if problems:
        raise ValueError("\n".join(problems[:50]))
    for entry in entries:
        if entry["grade"] in ("A", "B") and not entry.get("ruled"):
            unruled = entry["places"][0]
            print(f"note: no skeptic ruling yet for the {entry['grade']} at {unruled}")
        cursor = db.execute(
            "INSERT INTO entry (sura, title, category, grade, grade_before_skeptic, reason, confidence, muslim_case)"
            " VALUES (?,?,?,?,?,?,?,?)",
            (int(entry["places"][0].split(":")[0]), entry["title"], entry["category"], entry["grade"],
             entry.get("grade_before"), entry["reason"], entry["confidence"], entry.get("muslim_case")))
        entry_id = cursor.lastrowid
        for place in entry["places"]:
            entry_of.setdefault(place, []).append((entry_id, entry["grade"], entry["category"]))
        for r in entry["readings"]:
            db.execute("INSERT INTO entry_reading VALUES (?,?,?,?)",
                       (entry_id, r["arabic"], ", ".join(r["transmissions"]), r["english"]))
        db.executemany("INSERT OR IGNORE INTO entry_teaching VALUES (?,?)",
                       [(entry_id, n) for n in entry.get("teachings", [])])
        tests = dict(entry.get("tests") or {})
        if entry.get("hits") is not None:
            tests = {name: {"hit": name in entry["hits"], "note": entry["hits"].get(name, "")}
                     for name in TESTS[1:]}
        differs = undotted_differ(entry) if entry.get("six") \
            else any(places[p]["rasm_differs"] for p in entry["places"])
        tests["skeleton"] = {"hit": differs, "note": "The bare undotted letters differ." if differs
                             else "The bare undotted letters are the same."}
        db.executemany("INSERT INTO entry_test VALUES (?,?,?,?)",
                       [(entry_id, name, int(bool(t["hit"])), t.get("note", "")) for name, t in tests.items()])
        answer = add_quote(db, sources, entry["muslim_answer"], "muslim_answer", entry_id) \
            if entry.get("muslim_answer") else ""
        others = [add_quote(db, sources, q, "other", entry_id) for q in entry.get("other_quotes", [])]
        others += [add_quote(db, sources, q, "skeptic", entry_id) for q in entry.get("skeptic_quotes", [])]
        nashr = []
        for quote in dict.fromkeys(q for p in entry["places"] for q in nashr_words.get(p, [])):
            nashr.append(add_quote(db, sources, {"source": "books/nashr.txt", "quote": quote, "english": "",
                                                 "shows": "who reads what"}, "al_nashr", entry_id).strip())
        if entry["file"] == "triage":
            continue  # sorted in bulk: in the database, not in graded.csv
        graded_rows.append({
            "grade": entry["grade"],
            "place": " ".join(entry["places"]),
            "title": entry["title"],
            "category": entry["category"],
            **{f"reading_{i}": f"{r['arabic']} [{', '.join(r['transmissions'])}] {r['english']}"
               for i, r in enumerate(entry["readings"], 1)},
            "teachings": " ".join(map(str, entry.get("teachings", []))),
            **{f"test_{name}": ("YES: " if tests[name]["hit"] else "no: ") + tests[name].get("note", "")
               for name in TESTS if name in tests},
            "best_muslim_answer": answer,
            "muslim_case_argued_by_skeptic": entry.get("muslim_case") or "",
            "other_quotes": " || ".join(others),
            "al_nashr_on_who_reads_what": " || ".join(nashr),
            "grade_before_skeptic": entry.get("grade_before", ""),
            "reason": entry["reason"],
            "confidence": entry["confidence"],
        })
    for c in companions:
        work, page = sources.find(c["source"], c["quote"])
        db.execute("INSERT INTO companion_reading VALUES (?,?,?,?,?,?)",
                   (c["place"], c["who"], c["quote"], work, page, c["english"]))

    hafs_words = {}
    for sura, verse, word in load("hafs"):
        hafs_words.setdefault((sura, verse), []).append(word)
    new = {p for p in [*entry_of, *six_readings] if p not in places
           and (p in entry_of or any(d for _, d in six_readings[p].values()))}
    in_order = lambda p: tuple(map(int, p.split(":")))
    for place in sorted({*places, *new}, key=in_order):
        r = places.get(place)
        graded = entry_of.get(place, [])
        others = six_readings.get(place, {})
        sura, verse, word = in_order(place)
        if r:
            kind, rasm_differs = r["class"], r["rasm_differs"]
            readings = {name: (text, r["against_hafs"].get(name)) for name, text in r["readings"].items()}
        else:
            text = hafs_words[sura, verse][word - 1]
            kind, rasm_differs = "sound", False
            readings = {name: (text, None) for name in TRANSMISSIONS}
        categories = {c for _, _, c in graded}
        if kind == "sound" or not r:
            kind = ("word" if categories & {"meaning", "grammar"} else
                    "spelling" if "spelling" in categories else "sound")
        forms = [text for text, _ in readings.values()][:1] + [t for t, d in others.values() if d]
        rasm_differs = rasm_differs or len({rasm(f.split(" / ")[0]) for f in forms}) > 1 and not r
        readings.update(others)
        grade = min((g for _, g, _ in graded), key=GRADES.index, default=None)
        if grade is None and kind == "sound":
            grade = "D"
        cursor = db.execute(
            "INSERT INTO difference (sura, verse, word, source, class, rasm_differs, grade) VALUES (?,?,?,?,?,?,?)",
            (sura, verse, word, "texts" if r else "al-Nashr", kind, int(rasm_differs), grade))
        db.executemany("INSERT INTO difference_entry VALUES (?,?)",
                       [(cursor.lastrowid, entry_id) for entry_id, _, _ in graded])
        keep = kind != "sound"
        db.executemany("INSERT INTO reading VALUES (?,?,?,?)",
                       [(cursor.lastrowid, name, text if keep else None, differs)
                        for name, (text, differs) in readings.items() if keep or differs])
    add_patterns(db, sources)
    db.commit()
    db.execute("VACUUM")

    write_csv(OUT / "patterns.csv", [
        dict(zip(("strength", "title", "clash", "best_muslim_answer", "tested", "claim_a", "claim_b", "places"), row))
        for row in db.execute(
            """SELECT strength, title, clash, best_muslim_answer, tested,
               (SELECT who || ': ' || arabic || ' (' || work || ', ' || page || ') ' || english
                  FROM pattern_claim WHERE pattern_id = p.id AND side = 'a'),
               (SELECT who || ': ' || arabic || ' (' || work || ', ' || page || ') ' || english
                  FROM pattern_claim WHERE pattern_id = p.id AND side = 'b'),
               (SELECT group_concat(place, ' ') FROM pattern_place WHERE pattern_id = p.id)
               FROM pattern p ORDER BY CASE strength WHEN 'strong' THEN 1 WHEN 'moderate' THEN 2 ELSE 3 END, id""")])
    order = lambda row: (GRADES.index(row["grade"]), tuple(map(int, row["place"].split()[0].split(":"))))
    write_csv(OUT / "graded.csv", sorted(graded_rows, key=order))
    write_csv(OUT / "companions.csv", [
        dict(zip(("place", "who", "arabic", "work", "page", "english"), row))
        for row in db.execute("SELECT * FROM companion_reading ORDER BY rowid")])
    write_csv(OUT / "ungraded.csv", [
        {"sura": r["sura"], "verse": r["verse"], "word": r["word_index"], "class": r["class"],
         "rasm_differs": int(r["rasm_differs"]),
         **{name: r["readings"][name] for name in TRANSMISSIONS}}
        for place, r in places.items() if place in missing])
    db.close()
    return graded_rows


def write_csv(path, rows):
    if not rows:
        path.unlink(missing_ok=True)
        return
    fields = []
    for row in rows:
        fields += [f for f in row if f not in fields]
    # Keep the reading columns together.
    readings = sorted(f for f in fields if f.startswith("reading_"))
    if readings:
        at = fields.index("reading_1")
        rest = [f for f in fields if f not in readings]
        fields = rest[:at] + readings + rest[at:]
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fields)
        writer.writeheader()
        writer.writerows(rows)


if __name__ == "__main__":
    import collections
    import sys

    if sys.argv[1:2] == ["--check"]:
        problems = check_batch(pathlib.Path(sys.argv[2]))
        print("\n".join(problems) or "all good")
        sys.exit(bool(problems))
    rows = build()
    print(len(rows), "graded entries:", dict(collections.Counter(r["grade"] for r in rows)))
