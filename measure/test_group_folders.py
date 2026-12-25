"""Each group's materials in a folder of its own (the owner, Dec 21, 2026): its SOP, its responses, its
training plan and its fixed pieces in sops/<group>/, with only the shared files left in sops/. Each test names
the groups it reads (measure/test-groups.json), so that after a release the gate stopped, a fix to one group's
folder runs only that group's tests again. Run: python3 -m unittest discover -s measure -p 'test_*.py'"""
import json
import os
import re
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import coverage  # noqa: E402
import release  # noqa: E402

SKILL = os.path.join(ROOT, "skills", "apologetics-boot-camp")
SOPS = os.path.join(SKILL, "sops")
SHARED = {"00-overview-and-template.md", "01-methodology-questioning-them-to-death.md",
          "20-response-bank.md", "21-training-plans.md"}


def read(*parts):
    with open(os.path.join(ROOT, *parts), encoding="utf-8") as f:
        return f.read()


class EachGroupHasAFolder(unittest.TestCase):
    def test_every_group_holds_its_four_files_in_its_own_folder(self):
        for group, (_, _, number) in coverage.GROUPS.items():
            folder = os.path.join(SOPS, group)
            self.assertTrue(os.path.isdir(folder), group)
            self.assertEqual(sorted(os.listdir(folder)), sorted([
                f"{number}-{group}.md", f"20-response-bank-{group}.md", f"21-training-plans-{group}.md",
                "fixed-pieces.md"]), group)

    def test_only_the_shared_files_are_left_at_the_top(self):
        top = {n for n in os.listdir(SOPS) if os.path.isfile(os.path.join(SOPS, n))}
        self.assertEqual(top, SHARED)
        folders = {n for n in os.listdir(SOPS) if os.path.isdir(os.path.join(SOPS, n))}
        self.assertEqual(folders, set(coverage.GROUPS))

    def test_no_group_file_is_left_among_the_fixed_pieces_notes(self):
        fixed = os.path.join(SKILL, "fixed")
        left = [n for n in os.listdir(fixed) if os.path.splitext(n)[0] in coverage.GROUPS]
        self.assertEqual(left, [])

    def test_every_path_the_skill_names_exists(self):
        skill = read("skills", "apologetics-boot-camp", "SKILL.md")
        named = set(re.findall(r"`(sops/[\w./-]+\.md)`", skill))
        self.assertTrue(any("/" in n[len("sops/"):] for n in named), "the skill names no group folder")
        for path in named:
            self.assertTrue(os.path.exists(os.path.join(SKILL, path)), path)

    def test_the_skill_sends_the_coach_to_its_groups_folder_alone(self):
        skill = read("skills", "apologetics-boot-camp", "SKILL.md")
        self.assertIn("sops/islam/", skill)
        self.assertNotIn("`fixed/islam.md`", skill)
        self.assertRegex(skill, r"[Rr]ead nothing from another group's folder")

    def test_nothing_a_coach_reads_sends_him_to_the_deleted_doc(self):
        """The *Apologetics SOPs* doc held a copy of the SOPs and a training log. The owner had it deleted on
        Dec 25, 2026, and a change written before that can bring its name back when it merges. The overview's own
        title begins with the same words."""
        found = []
        for top in (SKILL, os.path.join(ROOT, "site", "prompts")):
            for folder, _, names in os.walk(top):
                for name in names:
                    path = os.path.relpath(os.path.join(folder, name), ROOT)
                    lines = read(path).splitlines()
                    found += [f"{path}:{n}" for n, line in enumerate(lines, 1)
                              if re.search(r"Apologetics SOPs(?!: Methods)|QNCnLJ2zj8F7bYETwZpLEa", line)]
        self.assertEqual(found, [])


class EachTestNamesItsGroups(unittest.TestCase):
    def groups(self):
        return json.loads(read("measure", "test-groups.json"))

    def test_every_test_is_listed_with_real_groups(self):
        groups = self.groups()
        self.assertEqual(sorted(groups), sorted(coverage.tests("HEAD")))
        for test, named in groups.items():
            self.assertTrue(named == "all" or (named and set(named) <= set(coverage.GROUPS)), test)

    def test_the_list_agrees_with_what_each_test_is_about(self):
        for test, named in self.groups().items():
            if named != "all":
                self.assertEqual(named, coverage.group_of(test, "HEAD"), test)


class ReuseByGroup(unittest.TestCase):
    OLD = {"results": [
        {"test": t, "coach": "sonnet", "cost": 1.0, "verdicts": {"01": {"passes": True, "reason": ""}}}
        for t in ("i", "j", "k", "n")]}
    GROUPS = {"i": ["islam"], "j": ["jehovahs-witnesses"], "k": ["islam"], "n": "all"}

    def plan(self, files):
        kept, run = release.reuse_plan(self.OLD, files, ["i", "j", "k", "n"], self.GROUPS)
        return sorted({r["test"] for r in kept}), run

    def test_a_fix_in_one_groups_folder_runs_that_groups_tests_and_those_of_every_group(self):
        self.assertEqual(self.plan([f"{coverage.SOPS}islam/10-islam.md"]), (["j"], ["i", "k", "n"]))

    def test_a_fix_in_two_groups_folders_runs_both(self):
        files = [f"{coverage.SOPS}islam/fixed-pieces.md", f"{coverage.SOPS}jehovahs-witnesses/11-jehovahs-witnesses.md"]
        self.assertEqual(self.plan(files), ([], ["i", "j", "k", "n"]))

    def test_a_change_to_a_shared_file_or_the_skill_runs_everything(self):
        for path in (f"{coverage.SOPS}20-response-bank.md", coverage.SKILL_MD,
                     "skills/apologetics-boot-camp/fixed/README.md"):
            self.assertEqual(self.plan([path]), ([], ["i", "j", "k", "n"]), path)

    def test_a_groups_spanish_scripture_counts_as_its_folder(self):
        self.assertEqual(self.plan(["skills/apologetics-boot-camp/scripture/es-islam.md"]), (["j"], ["i", "k", "n"]))


if __name__ == "__main__":
    unittest.main()
