"""Write one reading file per batch of groups: the verse, the readings and
what each commentary says about readings there, so a grader need not search.

    python3 dossier.py
"""
import json
import re

from clusters import all_places, clusters, place, reading_groups
from compare import core, load
from fetch import CACHE, books

READS = re.compile("قرا|قراه|القرا")


def norm(text):
    """Letters only, with alef and hamza ignored, so spellings match."""
    text = text.replace("\u0670", "ا")
    text = re.sub("[^\u0621-\u063a\u0641-\u064a\u0671 ]", "", text)
    text = re.sub("[اأإآٱء]", "", text)
    return text.translate(str.maketrans("ىئؤة", "ييوه"))


def flat(text):
    text = re.sub(r"PageEndV\d+P\d+|\bms\d+\b|~~|^# ", "", text, flags=re.M)
    return " ".join(text.split())


class Flat:
    """A work with a normalised copy that maps back to the printed text."""

    def __init__(self, text):
        self.text = flat(text)
        out, at = [], []
        for i, char in enumerate(self.text):
            n = norm(char)
            if n and not (n == " " and out and out[-1] == " "):
                out.append(n)
                at.append(i)
        self.norm, self.at = "".join(out), at

    def windows(self, needle, before, after, limit, near_reads=True):
        """Passages around `needle` that talk about readings."""
        spans, start = [], 0
        while needle and len(spans) < 40:
            i = self.norm.find(needle, start)
            if i < 0:
                break
            start = i + len(needle)
            a = self.at[max(0, i - before)]
            b = self.at[min(len(self.at) - 1, i + after)]
            if near_reads and not READS.search(norm_reads(self.text[a:b])):
                continue
            if spans and a <= spans[-1][1]:
                spans[-1][1] = b
            else:
                spans.append([a, b])
        out = " […] ".join(self.text[a:b] for a, b in spans)
        return out[:limit]


def norm_reads(text):
    return re.sub("[\u064b-\u0652]", "", text).replace("أ", "ا")


def tabari_verses():
    """{(sura, verse): text of the sections on that verse}."""
    out, sura, key = {}, 0, []
    for line in (books() / "tabari.txt").read_text(encoding="utf-8").splitlines():
        head = re.match(r"### \| \[(\d{3})\]", line)
        if head:
            sura, key = int(head[1]), []
            continue
        head = re.match(r"### \|\|+ \[[^\]]*?: (\d+)(?:_(\d+))?\]", line)
        if head:
            key = [(sura, v) for v in range(int(head[1]), int(head[2] or head[1]) + 1)]
        for k in key:
            out.setdefault(k, []).append(line)
    return {k: "\n".join(v) for k, v in out.items()}


def nashr_suras():
    """{sura: al-Nashr's section on the words of that sura}."""
    lines = (books() / "nashr.txt").read_text(encoding="utf-8").splitlines()
    first = next(i for i, l in enumerate(lines) if l.startswith("### | سورة البقرة") and i > 10000)
    heads = [i for i in range(first, len(lines)) if re.match(r"### \| (ومن )?سورة", lines[i])]
    grouped = [range(61, 67), range(67, 72), range(72, 78), range(78, 87), range(87, 115)]
    out, sura = {}, 2
    for n, start in enumerate(heads):
        end = heads[n + 1] if n + 1 < len(heads) else len(lines)
        if lines[start].startswith("### | ومن"):
            covered = grouped.pop(0)
        else:
            covered, sura = [sura], sura + 1
        section = "\n".join(lines[start:end])
        for s in covered:
            out[s] = section
    return out


class Books:
    def __init__(self):
        self.tabari = tabari_verses()
        self.baghawi = Flat((books() / "baghawi.txt").read_text(encoding="utf-8"))
        self.nashr = nashr_suras()
        self.cache = {}
        self.words = load("hafs")

    def verse(self, sura, verse):
        return [w for s, a, w in self.words if (s, a) == (sura, verse)]

    def cache_flat(self, key, text):
        if key not in self.cache:
            self.cache[key] = Flat(text)
        return self.cache[key]

    def passages(self, record):
        s, v, w = record["sura"], record["verse"], record["word_index"]
        verse = self.verse(s, v)
        word = norm(verse[w - 1])
        stem = re.sub("^[وف]", "", word) if len(word) > 3 else word
        out = {}
        if (s, v) in self.tabari:
            section = self.cache_flat(("t", s, v), self.tabari[(s, v)])
            hits = section.windows("قر", 60, 600, 100000, near_reads=False)
            focus = section.windows(stem, 300, 500, 2600)
            out["al-Tabari"] = focus or hits[:2000]
        # al-Baghawi: find the verse by its words, then the reading notes after it.
        anchor = norm(" ".join(verse[max(0, w - 3):w + 1]))
        at = self.baghawi.norm.find(anchor)
        if at >= 0:
            a = self.baghawi.at[at]
            near = Flat(self.baghawi.text[a:a + 7000])
            out["al-Baghawi"] = near.windows(stem, 150, 450, 1400)
        if s in self.nashr:
            out["al-Nashr"] = self.cache_flat(("n", s), self.nashr[s]).windows(stem, 150, 350, 700, near_reads=False)
        return {k: v for k, v in out.items() if v}


def dossier(number, group, law, works):
    lines = [f"## Group {number}{' (law verse)' if law else ''}",
             "Places: " + " ".join(place(r) for r in group)]
    shown, seen = 0, set()
    for r in group:
        shape = tuple(tuple(sorted(n for n, c in r["against_hafs"].items() if c == "word")),)
        if shown >= 2 and shape in seen or shown >= 6:
            continue
        shown, _ = shown + 1, seen.add(shape)
        lines += [f"### {place(r)} (undotted letters {'differ' if r['rasm_differs'] else 'same'})",
                  "Readings: " + reading_groups(r),
                  f"Hafs verse: {' '.join(works.verse(r['sura'], r['verse']))}"]
        if shown <= 3:
            lines += [f"**{name}:** {text}" for name, text in works.passages(r).items()]
    return "\n".join(lines) + "\n"


def triage():
    """{group number: the triage line} and the families named."""
    lines, families = {}, {}
    for path in sorted((CACHE.parent / "grades").glob("triage-*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        families.update(data["families"])
        lines.update({row["n"]: row for row in data["lines"]})
    return lines, families


if __name__ == "__main__":
    found = clusters([r for r in all_places() if r["sura"] != 3])
    lines, _ = triage()
    todo = [n for n, row in lines.items() if row["kind"] == "grade"]
    todo.sort(key=lambda n: (not lines[n].get("law"), n))
    works = Books()
    out = CACHE / "dossiers"
    out.mkdir(exist_ok=True)
    texts = [(n, dossier(n, found[n], lines[n].get("law"), works)) for n in todo]
    batch, size, count = [], 0, 0
    for n, text in texts + [(None, "")]:
        if batch and (n is None or size + len(text) > 120_000 or len(batch) >= 45):
            count += 1
            (out / f"batch-{count:02}.md").write_text("".join(batch), encoding="utf-8")
            batch, size = [], 0
        batch.append(text)
        size += len(text)
    print(len(todo), "groups in", count, "batches,", sum(len(t) for _, t in texts), "characters")
