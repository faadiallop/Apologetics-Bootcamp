#!/usr/bin/env python3
"""Prototype: pages of one group linked together, in three ways. Each page is checked alone (trees.py), then the links.

  python3 links.py            check the three ways and compare them
  python3 links.py --faults   plant one fault at a time in way 1 and show whether it is caught
"""
import copy, json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.dirname(HERE))
import trees
LONGEST = 6  # exchanges in one conversation, over every page it passes through

def load(way):
    folder, pages = os.path.join(HERE, way), {}
    read = lambda f: open(os.path.join(folder, f), encoding="utf-8").read()
    moves = {}
    if os.path.exists(os.path.join(folder, "map.md")):
        for l in read("map.md").splitlines()[4:]:
            page, says, to = trees.cells(l); moves[page, says] = "→ " + to
    for f in sorted(os.listdir(folder)):
        if f == "map.md": continue
        name = f[:-3]; pages[name] = t = trees.load_a(read(f))
        t["group"] = re.search(r"\| Group \| (\w+)", read(f))[1]
        for node in t["nodes"].values():
            for a in node["answers"]:
                if a["next"] == "MAP": a["next"] = moves.get((name, a["says"]), "MAP")
    return pages

def link(nxt):
    m = re.fullmatch(r"→ (\S+?)(?: (N\d+))?(?:, back to (\S+))?", nxt)
    return m and m.groups()

def routes(pages, page):
    done = []
    def go(page, at, seen, back):
        here = f"{page}:{at}"
        if here in seen: done.append(seen + ["LOOP"]); return
        if at == "END": done.append(seen + ["END"]); return
        if page not in pages or at not in pages[page]["nodes"]: done.append(seen + ["NOWHERE " + here]); return
        if at == "CHRIST" and back: go(*back[-1], seen, back[:-1]); return
        for nxt in dict.fromkeys(a["next"] for a in pages[page]["nodes"][at]["answers"]):
            l = link(nxt)
            if l:
                start = l[1] or (pages[l[0]]["start"] if l[0] in pages else "N1")
                go(l[0], start, seen + [here], back + [(page, l[2])] if l[2] else back)
            else: go(page, nxt, seen + [here], back)
    go(page, pages[page]["start"], [], [])
    return done

def problems(pages, said):
    out = []
    for name, t in pages.items():
        # Alone: a handed-over answer counts as reaching the turn, since the page it goes to is held to the same rule.
        alone = copy.deepcopy(t)
        for node in alone["nodes"].values():
            for a in node["answers"]:
                l = link(a["next"])
                if not l: continue
                if l[1]: out.append(f"{name}: a link lands inside {l[0]}, not at its first question")
                if l[0] not in pages: out.append(f"{name}: no page named {l[0]}")
                elif pages[l[0]]["group"] != t["group"]: out.append(f"{name}: {l[0]} belongs to another group, whose sources he may not receive")
                a["next"] = "CHRIST"
        mine = [s for s in said if s["page"] == name]
        out += [f"{name}: {p}" for p in trees.problems(alone) + trees.unhomed(alone, mine)]
        for r in routes(pages, name):
            shown = " > ".join(r)
            if r[-1] == "LOOP": out.append("goes round: " + shown)
            elif r[-1] != "END": out.append("leads nowhere: " + shown)
            elif not r[-2].endswith(":CHRIST"): out.append("ends before the turn to Christ: " + shown)
            if len(r) - 1 > LONGEST: out.append(f"longer than {LONGEST} exchanges: {shown}")
    return list(dict.fromkeys(out))

def main():
    said = json.load(open(os.path.join(HERE, "sayings.json"), encoding="utf-8")); ok = True
    for way in sorted(d for d in os.listdir(HERE) if d[0].isdigit()):
        pages = load(way); p = problems(pages, said); ok &= not p
        rs = [r for n in pages for r in routes(pages, n)]
        mosque = max(sum("mosque" in pages[x.split(":")[0]]["nodes"][x.split(":")[1]]["ask"] for x in r[:-1]) for r in rs)
        files = [open(os.path.join(HERE, way, f), encoding="utf-8").read() for f in os.listdir(os.path.join(HERE, way))]
        print(f"{way}: {len(p)} problems; longest {max(len(r) - 1 for r in rs)} exchanges; the mosque question asked at most {mosque} times in a talk; files {len(files)}; places naming the Iddah page {sum(len(re.findall('iddah', f)) for f in files)}; characters {sum(map(len, files))}")
        for x in p: print("   ", x)
        for r in routes(pages, "aisha"): print("    aisha:", " > ".join(r))
    if "--faults" in sys.argv:
        good = load("1-handoff")
        def make(f): t = copy.deepcopy(good); f(t); return t
        row = lambda t, p, n, i: t[p]["nodes"][n]["answers"][i]
        for name, t in {
            "a link to a page that isn't there": make(lambda t: row(t, "aisha", "N1", 0).update(next="→ iddah2")),
            "two pages that hand him back and forth": make(lambda t: row(t, "iddah", "N1", 2).update(next="→ aisha")),
            "a link into the middle of a page": make(lambda t: row(t, "aisha", "N1", 0).update(next="→ iddah N2")),
            "a link to a page that never turns to Christ": make(lambda t: [a.update(next="END") for a in t["iddah"]["nodes"]["N3"]["answers"]]),
            "a talk made too long by its links": make(lambda t: (t.update(third=copy.deepcopy(t["iddah"])), row(t, "iddah", "N3", 2).update(next="→ third"))),
            "a link to another group's page": make(lambda t: t["iddah"].update(group="Atheists")),
            "a handover that asks a second question": make(lambda t: row(t, "aisha", "N1", 0).update(reply='"Shall we look at the Qur\'an?"')),
        }.items():
            got = [x for x in problems(t, said)]; ok &= bool(got)
            print(f"{'CAUGHT' if got else 'MISSED'}  {name}: {got[0] if got else ''}")
    return 0 if ok else 1

if __name__ == "__main__": sys.exit(main())
