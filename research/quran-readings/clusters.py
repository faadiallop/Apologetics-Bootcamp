"""Group places where the same two forms differ, so one ruling can cover them."""
import collections
import json
import re

from compare import SHORT, TRANSMISSIONS, compare, core, load
from fetch import CACHE


def key(record):
    forms = sorted({"".join(core(w) for w in text.split()) for text in record["readings"].values()})
    return tuple(re.sub(f"^(و|ف)[{SHORT}]", "", f) for f in forms)


def all_places():
    path = CACHE / "all-places.json"
    if not path.exists():
        path.write_text(json.dumps(compare(), ensure_ascii=False), encoding="utf-8")
    return json.loads(path.read_text(encoding="utf-8"))


def clusters(records):
    groups = collections.defaultdict(list)
    for record in records:
        if record["class"] != "sound":
            groups[key(record)].append(record)
    return sorted(groups.values(), key=lambda g: (g[0]["sura"], g[0]["verse"], g[0]["word_index"]))


def place(record):
    return f"{record['sura']}:{record['verse']}:{record['word_index']}"


def context(words, record, span=5):
    """The Hafs words around a place."""
    verse = [w for s, a, w in words if (s, a) == (record["sura"], record["verse"])]
    i = record["word_index"] - 1
    return " ".join(verse[max(0, i - span):i + span + 1])


def reading_groups(record):
    """'arabic [who]' for each distinct reading at a place."""
    groups = collections.OrderedDict()
    for name in TRANSMISSIONS:
        text = record["readings"][name]
        groups.setdefault("".join(core(w) for w in text.split()), [text, []])[1].append(name)
    return " | ".join(f"{text or '(absent)'} [{','.join(who)}]" for text, who in groups.values())


if __name__ == "__main__":
    words = load("hafs")
    found = clusters([r for r in all_places() if r["sura"] != 3])
    lines = [f"{n}\t{len(g)}\t{place(g[0])}\t{g[0]['class']}\t{reading_groups(g[0])}\t{context(words, g[0], 3)}"
             for n, g in enumerate(found)]
    (CACHE / "clusters.tsv").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(len(found), "clusters")
