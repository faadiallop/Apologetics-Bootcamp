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

from compare import TRANSMISSIONS, compare, core
from fetch import CACHE, books, sura_3

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE / "data"
GRADED = {3: "surah-003"}  # surah: the stem of its grading files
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
    class TEXT NOT NULL CHECK (class IN ('word','spelling','sound')),
    rasm_differs INTEGER NOT NULL CHECK (rasm_differs IN (0,1)),
    entry_id INTEGER REFERENCES entry(id),
    grade TEXT CHECK (grade IN ('A','B','C','D','open')),  -- NULL: not yet graded
    UNIQUE (sura, verse, word)) STRICT;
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
    role TEXT NOT NULL CHECK (role IN ('muslim_answer','other','skeptic','teaching')),
    arabic TEXT NOT NULL, work TEXT NOT NULL, page TEXT NOT NULL,
    english TEXT NOT NULL, shows TEXT) STRICT;
CREATE TABLE companion_reading (
    place TEXT NOT NULL, who TEXT NOT NULL, arabic TEXT NOT NULL, work TEXT NOT NULL,
    page TEXT NOT NULL, english TEXT NOT NULL) STRICT;
CREATE INDEX difference_entry ON difference(entry_id);
CREATE INDEX difference_grade ON difference(grade);
CREATE INDEX entry_grade ON entry(grade);
CREATE INDEX entry_teaching_teaching ON entry_teaching(teaching_id);
CREATE INDEX entry_test_test ON entry_test(test, hit);
CREATE INDEX quote_entry ON quote(entry_id);
CREATE INDEX quote_teaching ON quote(teaching_id);
CREATE VIEW graded AS
    SELECT d.sura, d.verse, d.word, e.grade, e.category, e.title, e.reason, e.confidence, e.id AS entry_id
    FROM difference d JOIN entry e ON e.id = d.entry_id;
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


def read_gradings(sura, stem):
    entries, companions = [], []
    for path in sorted((HERE / "grades").glob(f"{stem}-[a-z].json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        entries += data["entries"]
        companions += data.get("companion_readings", [])
    skeptic = HERE / "grades" / f"{stem}-skeptic.json"
    rulings = json.loads(skeptic.read_text(encoding="utf-8"))["rulings"] if skeptic.exists() else []
    by_place = {p: e for e in entries for p in e["places"]}
    for ruling in rulings:
        entry = by_place[ruling["place"]]
        if entry["grade"] != ruling["grade_before"]:
            raise ValueError(f"skeptic ruling for {ruling['place']} does not match the grade given")
        if GRADES.index(ruling["grade_after"]) < GRADES.index(ruling["grade_before"]):
            raise ValueError(f"skeptic raised a grade at {ruling['place']}")
        entry.update(grade_before=ruling["grade_before"], grade=ruling["grade_after"],
                     reason=ruling["reason"], confidence=ruling["confidence"],
                     muslim_case=ruling.get("muslim_case"), skeptic_quotes=ruling.get("quotes", []))
    for entry in entries:
        if entry["grade"] in ("A", "B") and "grade_before" not in entry:
            raise ValueError(f"no skeptic ruling for the {entry['grade']} at {entry['places']}")
    return entries, companions


def check_entry(entry, places):
    """The entry's readings must be the ones the comparison found."""
    listed = [t for r in entry["readings"] for t in r["transmissions"]]
    if sorted(listed) != sorted(TRANSMISSIONS):
        raise ValueError(f"{entry['places']}: readings must cover each transmission once")
    for reading in entry["readings"]:
        cores = {"".join(core(w) for w in places[p]["readings"][t].split())
                 for p in entry["places"] for t in reading["transmissions"]}
        # A shared entry may show two forms, separated by a slash.
        for form in reading["arabic"].split("/"):
            if "".join(core(w) for w in form.split()) not in cores:
                raise ValueError(f"{entry['places']}: {form} is not what these transmissions read")
    if entry["category"] in ("meaning", "grammar") and entry["grade"] != "D":
        missing = set(TESTS[1:]) - set(entry.get("tests") or {})
        if missing or not entry.get("muslim_answer"):
            raise ValueError(f"{entry['places']}: missing tests {missing} or the Muslim answer")


def add_quote(db, sources, q, role, entry_id=None, teaching_id=None):
    work, page = sources.find(q["source"], q["quote"])
    db.execute("INSERT INTO quote VALUES (?,?,?,?,?,?,?,?)",
               (entry_id, teaching_id, role, q["quote"], work, page, q["english"], q.get("shows")))
    return f"{q['quote']} ({work}, {page}) {q['english']}"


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
                   [(name, reader) for name, (reader, _) in TRANSMISSIONS.items()])

    teachings = json.loads((HERE / "teachings.json").read_text(encoding="utf-8"))
    for t in teachings:
        db.execute("INSERT INTO teaching VALUES (?,?,?,?)", (t["id"], t["short"], t["teaching"], t.get("note")))
        for q in t["quotes"]:
            add_quote(db, sources, q, "teaching", teaching_id=t["id"])

    found = compare()
    places = {f"{r['sura']}:{r['verse']}:{r['word_index']}": r for r in found}
    graded_rows, entry_of = [], {}
    for sura, stem in GRADED.items():
        entries, companions = read_gradings(sura, stem)
        for entry in entries:
            check_entry(entry, places)
            cursor = db.execute(
                "INSERT INTO entry (sura, title, category, grade, grade_before_skeptic, reason, confidence, muslim_case)"
                " VALUES (?,?,?,?,?,?,?,?)",
                (sura, entry["title"], entry["category"], entry["grade"], entry.get("grade_before"),
                 entry["reason"], entry["confidence"], entry.get("muslim_case")))
            entry_id = cursor.lastrowid
            for place in entry["places"]:
                if place in entry_of or place not in places or places[place]["class"] == "sound":
                    raise ValueError(f"{place} is graded twice, or is not a word or spelling difference")
                entry_of[place] = (entry_id, entry["grade"])
            for r in entry["readings"]:
                db.execute("INSERT INTO entry_reading VALUES (?,?,?,?)",
                           (entry_id, r["arabic"], ", ".join(r["transmissions"]), r["english"]))
            db.executemany("INSERT INTO entry_teaching VALUES (?,?)",
                           [(entry_id, n) for n in entry.get("teachings", [])])
            tests = dict(entry.get("tests") or {})
            differs = any(places[p]["rasm_differs"] for p in entry["places"])
            tests["skeleton"] = {"hit": differs, "note": "The bare undotted letters differ." if differs
                                 else "The bare undotted letters are the same."}
            db.executemany("INSERT INTO entry_test VALUES (?,?,?,?)",
                           [(entry_id, name, int(bool(t["hit"])), t.get("note", "")) for name, t in tests.items()])
            answer = add_quote(db, sources, entry["muslim_answer"], "muslim_answer", entry_id) \
                if entry.get("muslim_answer") else ""
            others = [add_quote(db, sources, q, "other", entry_id) for q in entry.get("other_quotes", [])]
            others += [add_quote(db, sources, q, "skeptic", entry_id) for q in entry.get("skeptic_quotes", [])]
            row = {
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
                "grade_before_skeptic": entry.get("grade_before", ""),
                "reason": entry["reason"],
                "confidence": entry["confidence"],
            }
            graded_rows.append(row)
        for c in companions:
            work, page = sources.find(c["source"], c["quote"])
            db.execute("INSERT INTO companion_reading VALUES (?,?,?,?,?,?)",
                       (c["place"], c["who"], c["quote"], work, page, c["english"]))
        ungraded = [p for p, r in places.items() if r["sura"] == sura and r["class"] != "sound" and p not in entry_of]
        if ungraded:
            raise ValueError(f"surah {sura}: not graded: {ungraded}")

    for place, r in places.items():
        entry_id, grade = entry_of.get(place, (None, None))
        if r["class"] == "sound":
            grade = "D"
        cursor = db.execute(
            "INSERT INTO difference (sura, verse, word, class, rasm_differs, entry_id, grade) VALUES (?,?,?,?,?,?,?)",
            (r["sura"], r["verse"], r["word_index"], r["class"], int(r["rasm_differs"]), entry_id, grade))
        keep = r["class"] != "sound"
        db.executemany("INSERT INTO reading VALUES (?,?,?,?)",
                       [(cursor.lastrowid, name, text if keep else None, r["against_hafs"].get(name))
                        for name, text in r["readings"].items()
                        if keep or name in r["against_hafs"]])
    db.commit()
    db.execute("VACUUM")

    order = lambda row: (GRADES.index(row["grade"]), tuple(map(int, row["place"].split()[0].split(":"))))
    write_csv(OUT / "graded.csv", sorted(graded_rows, key=order))
    write_csv(OUT / "companions.csv", [
        dict(zip(("place", "who", "arabic", "work", "page", "english"), row))
        for row in db.execute("SELECT * FROM companion_reading ORDER BY rowid")])
    write_csv(OUT / "ungraded.csv", [
        {"sura": r["sura"], "verse": r["verse"], "word": r["word_index"], "class": r["class"],
         "rasm_differs": int(r["rasm_differs"]),
         **{name: r["readings"][name] for name in TRANSMISSIONS}}
        for place, r in places.items() if r["class"] != "sound" and r["sura"] not in GRADED])
    db.close()
    return graded_rows


def write_csv(path, rows):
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

    rows = build()
    print(len(rows), "graded entries:", dict(collections.Counter(r["grade"] for r in rows)))
