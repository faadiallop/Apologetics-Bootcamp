#!/usr/bin/env python3
"""Prototype for idea #622: load a conversation tree from each of three forms, and check it.

  python3 trees.py            check the three forms, and that they hold the same tree
  python3 trees.py --build    write forms B and C again from form A
  python3 trees.py --faults   plant one fault at a time and show whether the checks catch it

Nothing in the skill or the site reads this. Standard library only.
"""
import copy, json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "measure"))
A = os.path.join(HERE, "a-markdown", "muhammad-and-aisha.md")
B = os.path.join(HERE, "b-data", "muhammad-and-aisha.json")
C = os.path.join(HERE, "c-bank-rows", "rows.md")
QURAN = json.load(open(os.path.join(HERE, "quran-verses-used.json"), encoding="utf-8"))["itani"]
SAYINGS = os.path.join(HERE, "sayings.json")
COLS = ("says", "reply", "support", "next")
LONGEST = 6          # exchanges from the first question to the end
# What a support cell may name: the Bible, the Qur'an verses kept here, these hadith books, and a report that the
# page's own sources list gives as graded sound.
HADITH = {"Bukhari", "Muslim", "Abu Dawud", "Tirmidhi", "Nasa'i", "Ibn Majah"}
GOSPEL = ("1 Cor. 15:3–4", "Mark 1:15")   # the turn, for him who listens, rests on these: his death and rising, and the call

def cells(line):
    return [c.strip() for c in line.strip().strip("|").split("|")]

def graded_sound(text):
    """The reports that the page's "Sources to show him" list gives as graded sound, as "Book number"."""
    listed = re.search(r"^### Sources to show him$(.*?)(?=^What his side says|^##|\Z)", text, re.M | re.S)
    lines = [l for l in (listed[1].splitlines() if listed else []) if l.startswith("- ") and "graded sound" in l]
    return sorted({f"{m[1]} {m[2]}" for l in lines for m in re.finditer(r"\[([A-Z][^\]\d]*?) (\d+)\]", l)})

def load_a(text):
    tree = {"start": re.search(r"\| Starts at \| (\S+) \|", text)[1], "nodes": {}}
    if graded_sound(text): tree["sound"] = graded_sound(text)
    for part in re.split(r"^## ", text, flags=re.M)[1:]:
        head, body = part.split("\n", 1)
        ask, support = re.search(r"^\*\*Ask:\*\* (.+)$", body, re.M), re.search(r"^\*\*Support:\*\* (.+)$", body, re.M)
        rows = [cells(l) for l in body.splitlines() if l.startswith("|")][2:]
        bad = [r for r in rows if len(r) != 4]
        if bad: raise ValueError(f"a row without four cells: {bad[0]}")
        tree["nodes"][head.split(".")[0]] = {"title": head.split(". ", 1)[1], "ask": ask[1] if ask else "", "support": support[1] if support else "",
                                             "answers": [dict(zip(COLS, r)) for r in rows]}
    return tree

def load_b(text):
    return json.loads(text)

def load_c(text):
    """The bank's own table with two more columns, "At" and "Next". A node's own question is a row whose member says nothing."""
    tree = {"start": None, "nodes": {}}
    for l in text.splitlines():
        if not re.match(r"\| \d+ \|", l): continue
        _, says, where, reply, at, nxt = cells(l)
        if says.startswith("*Question"):
            title = re.search(r"\((.+)\)", says)[1]
            tree["nodes"][at] = {"title": title, "ask": reply, "support": where, "answers": []}
            tree["start"] = tree["start"] or at
        else:
            tree["nodes"][at]["answers"].append({"says": says, "reply": reply, "support": where, "next": nxt})
    return tree

def to_c(tree):
    out, n = ["| # | They say | Support | Reply and tactic | At | Next |", "| --- | --- | --- | --- | --- | --- |"], 260
    for k, node in tree["nodes"].items():
        out.append(f"| {n} | *Question* ({node['title']}) | {node['support']} | {node['ask']} | {k} | |"); n += 1
        for a in node["answers"]:
            out.append(f"| {n} | {a['says']} | {a['support']} | {a['reply']} | {k} | {a['next']} |"); n += 1
    return "\n".join(out) + "\n"

def paths(tree):
    """Every way through the tree, as lists of node names; a loop ends in 'LOOP'."""
    done = []
    def go(at, seen):
        if at in seen: done.append(seen + ["LOOP"]); return
        if at not in tree["nodes"]: done.append(seen + [at]); return
        for nxt in dict.fromkeys(a["next"] for a in tree["nodes"][at]["answers"]) or ["STOPS"]: go(nxt, seen + [at])
    go(tree["start"], [])
    return done

def problems(tree):
    out, nodes = [], tree["nodes"]
    ways = paths(tree)
    for w in ways:
        shown = " > ".join(w)
        if w[-1] == "LOOP": out.append(f"goes round: {shown}")
        elif w[-1] != "END": out.append(f"leads nowhere: {shown}")
        elif w[-2] != "CHRIST": out.append(f"ends before the turn to Christ: {shown}")
        if len(w) - 1 > LONGEST: out.append(f"longer than {LONGEST} exchanges: {shown}")
    out += [f"{n}: nothing leads here" for n in nodes if not any(n in w for w in ways)]
    if len(nodes.get("CHRIST", {}).get("answers", [])) < 2: out.append("CHRIST: needs a way for him who is ready and for him who is not")
    if not any(all(g in a["support"] for g in GOSPEL) for a in nodes.get("CHRIST", {}).get("answers", [])): out.append("CHRIST: no answer tells the gospel")
    for n, node in nodes.items():
        if node["ask"].count("?") != 1: out.append(f"{n}: must ask one question")
        out += [f"{n}, '{a['says']}': the reply asks a question; a reply is a statement, and a question is the next node" for a in node["answers"] if "?" in a["reply"]]
        seen = {}
        for a in node["answers"]:
            if not a["reply"]: out.append(f"{n}, '{a['says']}': no reply")
            if not a["support"]: out.append(f"{n}, '{a['says']}': no support")
            key = (a["reply"], a["next"])
            if key in seen: out.append(f"{n}: '{a['says']}' and '{seen[key]}' get one reply, so they are one row")
            seen[key] = a["says"]
    return out + misquoted(tree)

def cited(cell, sound=frozenset()):
    """The text of every verse a support cell names, and what in the cell is no primary source. "Q 65:4; 33:49" carries its book on."""
    import checks
    global _BIBLE
    try: _BIBLE
    except NameError: _BIBLE = checks.load_bible()
    texts, wrong, book = [], [], None
    for part in [p.strip() for p in cell.split(";") if p.strip()]:
        m = re.fullmatch(r"(?:(.+?)\.? )?(\d[\d:,–\- ]*)", part)
        if not m: wrong.append(part); continue
        book = m[1] or book
        if book in HADITH or f"{book} {m[2].strip()}" in sound: continue
        if book != "Q" and book not in checks.BOOK_NAMES: wrong.append(part); continue
        name = None if book == "Q" else checks.BOOK_NAMES[book]
        for piece in re.split(r",\s*", m[2].split(":", 1)[-1]):
            chapter, ends = int(m[2].split(":")[0]), [int(v) for v in re.split("[–-]", piece)]
            for v in range(ends[0], ends[-1] + 1):
                try: texts.append(QURAN[f"{chapter}:{v}"] if name is None else _BIBLE[name][chapter - 1][v - 1])
                except (KeyError, IndexError): wrong.append(part)
    return texts, wrong

def misquoted(tree):
    """Each cell of support names real verses or hadith, and each quotation inside a line stands in a verse that its own row or its node names."""
    squash = lambda s: re.sub(r"\W+", " ", s.replace("’", "'")).strip().lower()
    out = []
    for n, node in tree["nodes"].items():
        own, wrong = cited(node["support"], tree.get("sound", ()))
        if not node["support"]: out.append(f"{n}: no support")
        for text, support in [(node["ask"], "")] + [(a["reply"], a["support"]) for a in node["answers"]]:
            more, bad = cited(support, tree.get("sound", ()))
            out += [f"{n}: not a primary source, or not a verse kept here: {w}" for w in wrong + bad]
            wrong = []
            quotes = re.findall(r"(?<!\w)['‘](.+?)['’](?!\w)", text) + re.findall(r'that he came "([^"]+)"|with him[^"]*"([^"]+)"', text)
            quotes = [q if isinstance(q, str) else (q[0] or q[1]) for q in quotes] + re.findall(r"“([^”]+)”", text)
            verses = squash(" ".join(own + more))
            out += [f"{n}: these words are in no verse named beside them: {q}" for q in quotes if squash(q) not in verses]
    return out

def unhomed(tree, sayings):
    """The two halves of 'smallest tree that reaches the point': every recorded saying has a row, and every row answers a recorded saying."""
    rows = {(n, a["says"]) for n, node in tree["nodes"].items() for a in node["answers"]}
    used = {(s["node"], s["row"]) for s in sayings}
    return [f"no row for: {s['saying']}" for s in sayings if (s["node"], s["row"]) not in rows] + \
           [f"{n}: no one is recorded as saying '{r}'" for n, r in sorted(rows - used)]

def faults(tree):
    def make(change):
        t = copy.deepcopy(tree); change(t["nodes"]); return t
    row = lambda n, node, i: n[node]["answers"][i]
    return {
        "a reply points to a node that isn't there": make(lambda n: row(n, "N2", 0).update(next="N9")),
        "a branch goes round": make(lambda n: row(n, "N3", 1).update(next="N2")),
        "a branch ends with no turn to Christ": make(lambda n: row(n, "N4", 1).update(next="END")),
        "a node nothing leads to": make(lambda n: n.update(N7=copy.deepcopy(n["N3"]))),
        "no way for him who isn't ready": make(lambda n: n["CHRIST"].update(answers=n["CHRIST"]["answers"][:1])),
        "two questions in one turn": make(lambda n: row(n, "N2", 0).update(reply="\"Are you sure?\"")),
        "a closing reply that asks a question": make(lambda n: row(n, "CHRIST", 1).update(reply="\"Will you read it?\"")),
        "a verse of the Bible misquoted": make(lambda n: row(n, "CHRIST", 0).update(reply=row(n, "CHRIST", 0)["reply"].replace("placed His hands", "laid His hands"))),
        "a verse of the Qur'an misquoted": make(lambda n: n["N2"].update(ask=n["N2"]["ask"].replace("have not menstruated", "have not yet menstruated"))),
        "a true quotation set beside the wrong verse": make(lambda n: row(n, "N4", 3).update(support="Rom. 2:16; Song 8:8")),
        "a verse that doesn't exist": make(lambda n: row(n, "N4", 1).update(support="Rom. 2:99")),
        "a row with no reply": make(lambda n: row(n, "N3", 0).update(reply="")),
        "a turn to Christ with no gospel in it": make(lambda n: row(n, "CHRIST", 0).update(reply="\"Go in peace.\"", support="Mark 10:13–16")),
        "a commentary used as support": make(lambda n: row(n, "N2", 1).update(support="Ibn Kathir on Q 65:4")),
        "a report outside the six books that no source list grades": make(lambda n: row(n, "N2", 1).update(support="Ahmad 3422")),
        "two rows that say one thing": make(lambda n: n["N3"]["answers"].append(dict(row(n, "N3", 1), says="Scholars forbid it until she is ready"))),
        "a row no one has been heard to say": make(lambda n: n["N3"]["answers"].append(dict(says="Invented", reply="\"I hear you.\"", support="Q 65:4", next="N4"))),
        "a row cut that someone does say": make(lambda n: n["N2"]["answers"].pop(1)),
    }

def main():
    read = lambda p: open(p, encoding="utf-8").read()
    tree = load_a(read(A))
    if "--build" in sys.argv:
        open(B, "w", encoding="utf-8").write(json.dumps(tree, ensure_ascii=False, indent=1) + "\n")
        open(C, "w", encoding="utf-8").write(to_c(tree))
    forms = {"A": tree, "B": load_b(read(B)), "C": load_c(read(C))}
    said = json.load(open(SAYINGS, encoding="utf-8")) if os.path.exists(SAYINGS) else []
    ok = True
    for name, t in forms.items():
        p = problems(t) + (unhomed(t, said) if said else [])
        same = t == tree
        ok &= not p and same
        print(f"form {name}: {len(t['nodes'])} nodes, {sum(len(n['answers']) for n in t['nodes'].values())} rows, {len(paths(t))} routes, longest {max(len(w) - 1 for w in paths(t))} exchanges; same tree as A: {same}; problems: {len(p)}")
        for x in p: print("   ", x)
    if "--faults" in sys.argv:
        for name, t in faults(tree).items():
            got = problems(t) + (unhomed(t, said) if said else [])
            ok &= bool(got)
            print(f"{'CAUGHT' if got else 'MISSED'}  {name}: {got[0] if got else ''}")
    return 0 if ok else 1

if __name__ == "__main__":
    sys.exit(main())
