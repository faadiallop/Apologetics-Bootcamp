"""Test of the training plans (#277, C4): no training plan file calls the person the trainee
talks with his "opponent"; the skill calls him the member.
Run: python3 -m unittest discover -s measure -p 'test_*.py'"""
import glob
import os
import re
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "measure"))
import checks  # noqa: E402

SOPS = os.path.join(ROOT, "skills", "apologetics-boot-camp", "sops")
WORD = re.compile(r"\bopponents?\b", re.IGNORECASE)


class NoOpponent(unittest.TestCase):
    def test_c4_no_training_plan_file_uses_the_word_opponent(self):
        files = sorted(glob.glob(os.path.join(SOPS, "21-training-plans*.md")) + glob.glob(os.path.join(SOPS, "*", "21-training-plans*.md")))
        self.assertEqual(len(files), 8, "the shared plan and the seven group plans")
        found = []
        for path in files:
            with open(path, encoding="utf-8") as f:
                for n, line in enumerate(f, 1):
                    if WORD.search(line):
                        found.append(f"{os.path.basename(path)}:{n}")
        self.assertEqual(found, [])


SAYS_THE_FLAW = re.compile(
    r"\bto the coach\b|\b(say|says|saying|name|names|naming|state|states|tell|tells)\b[^|.]*\bthe flaw\b",
    re.IGNORECASE)


class FlawShownByTheQuestion(unittest.TestCase):
    def test_c18_no_plan_asks_him_to_say_the_flaw_before_the_question(self):
        """D2, C18: the flaw is shown by the question he asks; no plan has him say it to the coach first."""
        files = sorted(glob.glob(os.path.join(SOPS, "21-training-plans*.md")) + glob.glob(os.path.join(SOPS, "*", "21-training-plans*.md")))
        found = []
        rows = 0
        for path in files:
            with open(path, encoding="utf-8") as f:
                for n, line in enumerate(f, 1):
                    if re.match(r"\|\s*9\. Find the flaw", line):
                        rows += 1
                        if SAYS_THE_FLAW.search(line):
                            found.append(f"{os.path.basename(path)}:{n}")
        self.assertEqual(rows, 7, "each group's plan has its Find the flaw row")
        self.assertEqual(found, [])

    def test_each_row_to_find_the_flaw_in_has_its_flaw_named(self):
        """The round is passed on "Right flaw exposed by his question," so the plan or the bank must say which flaw
        a row holds, or the coach has nothing to mark him against."""
        flaw, found = re.compile(r"Suicide|Sibling Rivalry|Infanticide|Roof|unfalsifiable|burden", re.IGNORECASE), []
        for group, path in group_plans().items():
            replies = dict(re.findall(r"(?m)^\| (\d+) \|.*\| ([^|]+) \|$", read(os.path.join(SOPS, group, f"20-response-bank-{group}.md"))))
            member = next(cells[3] for n, _, cells, _ in stage_rows(path) if n == 9)
            labels = {n: label for rows, label in re.findall(r"((?:\d+(?:, | and )?)+) \(([^)]*)\)", member) for n in re.findall(r"\d+", rows)}
            for n in map(str, rows_named(member)):
                if not flaw.search(" ".join([labels.get(n, ""), *re.findall(r"\([^()]+\)", replies.get(n, ""))])):
                    found.append(f"{group}: row {n}")
        self.assertEqual(found, [])


# Blueprint #322, T1 (#323): Experts and facts is its own tactic, in its own stage right after Find the flaw,
# cleared on two passing rounds in a row like the other tactics.

GROUP_PLAN = re.compile(r"21-training-plans-(.+)\.md$")
STAGE_ROW = re.compile(r"^\|\s*(\d+)\.\s*([^|]+?)\s*\|")
SETS = re.compile(r"\bsets?\b", re.IGNORECASE)
RHODES = re.compile(r"\bRhodes\b")
FACTS = re.compile(r"\bFacts\b")


def group_plans():
    """{group: path} for each group's plan."""
    out = {}
    for path in sorted(glob.glob(os.path.join(SOPS, "*", "21-training-plans-*.md"))):
        out[GROUP_PLAN.search(os.path.basename(path)).group(1)] = path
    return out


def stage_rows(path):
    """[(number, name, cells, line)] for each stage row of a plan's table, in order."""
    rows = []
    with open(path, encoding="utf-8") as f:
        for line in f:
            m = STAGE_ROW.match(line)
            if m:
                cells = [c.strip() for c in line.strip().strip("|").split("|")]
                rows.append((int(m.group(1)), m.group(2), cells, line))
    return rows


def kinds_the_material_uses(group):
    """The kinds of Experts and facts the group's material uses, read from its fixed teaching pieces
    (a group has a piece only for the tactics its material uses)."""
    with open(os.path.join(SOPS, group, "fixed-pieces.md"),
              encoding="utf-8") as f:
        text = f.read()
    kinds = set()
    if re.search(r"(?m)^## tactic-rhodes-scholar$", text):
        kinds.add("Rhodes")
    if re.search(r"(?m)^## tactic-just-the-facts$", text):
        kinds.add("Facts")
    return kinds


class ExpertsAndFactsStage(unittest.TestCase):
    def test_c1_each_plan_has_experts_and_facts_right_after_find_the_flaw(self):
        """#323, C1: stage "10. Experts and facts" follows "9. Find the flaw", names only the kinds the
        group's material uses, with a "Pass when" line of its own; Find the flaw names neither kind."""
        plans = group_plans()
        sops = {re.match(r"1\d-(.+)\.md$", os.path.basename(f)).group(1) for f in glob.glob(os.path.join(SOPS, "*", "1[0-9]-*.md"))}
        self.assertEqual(set(plans), sops, "a plan for every group's SOP")
        for group, path in plans.items():
            with self.subTest(group=group):
                rows = stage_rows(path)
                names = [(n, name) for n, name, _, _ in rows]
                self.assertIn((9, "Find the flaw"), names)
                at = names.index((9, "Find the flaw"))
                self.assertGreater(len(rows), at + 1, "a stage after Find the flaw")
                self.assertEqual(names[at + 1], (10, "Experts and facts"))
                flaw, experts = rows[at][2], rows[at + 1][2]
                self.assertEqual(len(experts), 5, "stage, skill, drill, member, pass when")
                body = " ".join(experts[1:])
                named = {k for k, rx in (("Rhodes", RHODES), ("Facts", FACTS)) if rx.search(body)}
                self.assertEqual(named, kinds_the_material_uses(group))
                self.assertTrue(experts[4], "a Pass when line")
                self.assertNotEqual(experts[4], flaw[4], "a Pass when line of its own")
                flaw_text = " ".join(flaw)
                self.assertIsNone(RHODES.search(flaw_text), "Find the flaw names Rhodes Scholar")
                self.assertIsNone(FACTS.search(flaw_text), "Find the flaw names Just the Facts")

    def test_no_bank_names_a_kind_its_group_is_never_taught(self):
        for group in group_plans():
            labels = " ".join(re.findall(r"\(([^()]+)\)", read(os.path.join(SOPS, group, f"20-response-bank-{group}.md"))))
            named = {kind for kind, rx in (("Rhodes", RHODES), ("Facts", FACTS)) if rx.search(labels)}
            with self.subTest(group=group):
                self.assertLessEqual(named, kinds_the_material_uses(group))


def members(group, path):
    """A group's kinds of member with how each talks, easiest first, and the kinds that open only after two debriefed
    conversations: all but the first three (four for Icon Veneration, whose first is one of two, by his church)."""
    sop = re.match(r"## Training plan: (?:The )?(.+)", read(path)).group(1)
    table = re.findall(r"(?m)^\| ([^|]+?) \| ([^|]+?) \| ([^|]+) \|$", read(os.path.join(SOPS, "20-response-bank.md")))
    kinds = {kind: talks for name, kind, talks in table if name == sop}
    return kinds, list(kinds)[4 if group == "icon-veneration" else 3:]


class MembersOpenToHim(unittest.TestCase):
    def test_no_drill_is_played_by_a_member_who_opens_late(self):
        """The rule of RowsHisMemberMaySay below, for the member a drill names too, and for the rows inside a range
        ("rows 83 to 85"). It lists every fault at once."""
        found = []
        for group, path in group_plans().items():
            mine, late = members(group, path)
            self.assertGreaterEqual(len(mine), 3, f"{group}: its kinds of member")
            marks = {int(n): mark.lower() for n, mark in MARK.findall(read(os.path.join(SOPS, group, f"20-response-bank-{group}.md")))}
            for stage, _, cells, _ in stage_rows(path):
                if cells[3] == "None":  # no one plays a member there
                    continue
                drill = " | ".join(cells[2:4])
                found += [f"{group}, stage {stage}: {kind}" for kind in late if kind.lower() in drill.lower()]
                rows = set(rows_named(cells[2]) + rows_named(cells[3]))
                for first, last in re.findall(r"\b(\d+) to (\d+)\b", drill):
                    if {int(first), int(last)} <= rows:
                        rows |= set(range(int(first), int(last)))
                for n in sorted(rows):
                    his = [kind for kind in mine if kind.lower() in marks.get(n, "")]
                    if his and set(his) <= set(late):
                        found.append(f"{group}, stage {stage}: row {n}, which only {his} may say")
        self.assertEqual(found, [])

    def test_no_lesson_on_a_tactic_quotes_a_member_who_opens_late(self):
        """The lesson before a drill gives something a member says. A line that only a late kind says is one that
        the trainee can't meet yet."""
        plain, found = lambda text: " ".join(re.findall(r"[a-z']+", text.lower())), []
        for group, path in group_plans().items():
            mine, late = members(group, path)
            said = re.findall(r"(?m)^\| (\d+) \| \*([^*|]+):\*([^|]+)", read(os.path.join(SOPS, group, f"20-response-bank-{group}.md")))
            # A row may open with what it answers, a verse or the trainee's own question: 'Of "who pays?": ...'.
            theirs = {n: plain(re.sub(r'^ Of "[^"]*"', "", words)) for n, mark, words in said if any(kind.lower() in mark.lower() for kind in late)
                      and not any(kind.lower() in mark.lower() for kind in mine if kind not in late)}
            for tactic, say in re.findall(r"(?m)^## (tactic-\S+)\s+say: (.+)", read(os.path.join(SOPS, group, "fixed-pieces.md"))):
                for quote in map(plain, re.findall(r'"([^"]+)"', say)):
                    found += [f"{group}, {tactic}: row {n}" for n, words in theirs.items() if len(quote.split()) > 4 and quote in words]
        self.assertEqual(found, [])

    def test_the_member_who_steamrolls_is_marked_as_one_who_may(self):
        """In a full conversation a member cuts in only if his line in 20-response-bank.md says that he may, so the
        kind that Stage 6 is drilled with must say it, or the steamroller never comes back after its drill."""
        for group, path in group_plans().items():
            stage = next(cells[3] for n, _, cells, _ in stage_rows(path) if n == 6)
            may = [kind for kind, talks in members(group, path)[0].items() if "steamroll" in talks]
            with self.subTest(group=group):
                self.assertTrue(any(re.sub(r" \(.*", "", kind) in stage for kind in may), f"{stage!r} names none of {may}")


class ExpertsAndFactsNotInSets(unittest.TestCase):
    def test_c2_sets_count_for_find_the_flaw_alone(self):
        """#323, C2: the shared rule for passing a stage, and every group plan, count sets for Find the
        flaw alone, and Turn to Christ waits on stages 3 to 10."""
        with open(os.path.join(SOPS, "21-training-plans.md"), encoding="utf-8") as f:
            rule = [line for line in f if line.startswith("**Passing a stage.**")]
        self.assertEqual(len(rule), 1, "the shared plan's rule for passing a stage")
        rule = rule[0]
        self.assertTrue(SETS.search(rule), "the rule counts sets for Find the flaw")
        for m in SETS.finditer(rule):
            stages = re.findall(r"Stage (\d+), ([^,]+),", rule[:m.start()])
            self.assertTrue(stages, "sets named before any stage")
            self.assertEqual(stages[-1], ("9", "Find the flaw"), "sets counted for another stage")
        self.assertNotRegex(rule, r"(?i)experts|Rhodes|\bFacts\b")
        for group, path in group_plans().items():
            with self.subTest(group=group):
                with open(path, encoding="utf-8") as f:
                    with_sets = [line for line in f if SETS.search(line) or re.search(r"\bset's\b", line)]
                self.assertEqual(len(with_sets), 1, "sets named on one line only")
                self.assertRegex(with_sets[0], r"^\|\s*9\. Find the flaw\s*\|")
                christ = [cells for _, name, cells, _ in stage_rows(path) if name == "Turn to Christ"]
                self.assertEqual(len(christ), 1)
                self.assertRegex(" ".join(christ[0]), r"Stages 3[–-]10\b")


# A row's opening mark names the kinds of member who may say it, as the site reads it (topicRowsFor, site/src/practice.ts).
MARK = re.compile(r"(?m)^\| (\d+) \| \*([^*|]+):\*")
PERSONA = re.compile(r"(?m)^\| ([^|]+?) \| ([^|]+?) \| [^|]+ \|$")


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def rows_named(cell):
    """The bank rows that a cell of a plan names, without the numbers of a chapter or verse, or of a label such as "(ch. 9)"."""
    tail = checks.REF_RE.sub(" ", cell[cell.find("row"):]) if "row" in cell else ""
    tail = re.sub(r"\((?![^()]*\brow)[^()]*\)", " ", tail)
    return [int(n) for n in re.findall(r"(?<![\w.:-])\d+(?![\w:-])", tail)]


class RowsHisMemberMaySay(unittest.TestCase):
    def test_a_drill_names_only_rows_that_a_member_open_to_him_may_say(self):
        """Until he has debriefed two real conversations he meets only his group's first three kinds of member
        (20-response-bank.md, "Personas"). A drill that names another kind's row has no one to say it."""
        kinds = PERSONA.findall(read(os.path.join(SOPS, "20-response-bank.md")))
        for group, path in group_plans().items():
            sop = re.match(r"## Training plan: (?:The )?(.+)", read(path)).group(1)
            mine = [kind for name, kind in kinds if name == sop]
            # Icon Veneration's first is one of two, by the church he trains for.
            open_to_him = mine[:4 if group == "icon-veneration" else 3]
            marks = {int(n): mark.lower() for n, mark in MARK.findall(read(os.path.join(SOPS, group, f"20-response-bank-{group}.md")))}
            named = [(stage, n) for stage, _, cells, _ in stage_rows(path) for cell in cells[2:4] for n in rows_named(cell)]
            with self.subTest(group=group):
                self.assertGreaterEqual(len(mine), 3, "the group's kinds of member")
                for stage, n in named:
                    theirs = [kind for kind in mine if kind.lower() in marks.get(n, "")]
                    self.assertTrue(not theirs or set(theirs) & set(open_to_him), f"stage {stage}: only {theirs} may say row {n}")


if __name__ == "__main__":
    unittest.main()
