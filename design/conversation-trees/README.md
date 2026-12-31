# Conversation trees for the boot camp's SOPs: a design

A design and its test, for ideas #622 and #623. Nothing in the skill, the coach or the site reads this folder.

The blueprint is filed as #666; `BLUEPRINT.md` is its earlier copy. Pages link by handing the talk over (`linked/README.md`), and the pages to build are the two in `linked/1-handoff/`; the single page in `a-markdown/` came before them.

**The primary example** of a finished page is [The First Reciter](https://github.com/faadiallop/Apologetics-Bootcamp/blob/claude/ibn-masud-sop/skills/apologetics-boot-camp/sops/islam/30-islam-ibn-masud.md) (draft PR 682). The blank page is in the blueprint.

## The model

A topic's SOP is a small tree of **nodes**. A node is one idea, put as one question (**Ask**), with its source. Under it stand the answers people really give, and each answer has four cells: what he says, the reply, its support, and the next node.

Answers that need the same next question lead to the same node, so the routes join again and the tree stays small. Every route comes to the node **CHRIST**, which has a way for the man who is ready and a way for the man who isn't.

| Rule of the tree | How it is kept |
| --- | --- |
| Every node asks one question, and every reply is a flat statement (the owner, Dec 31, 2026). A question the trainee would want to ask becomes the next node, without forking the tree more than it needs | checked by `trees.py`: a reply with a question mark fails; the forking by reading |
| Every route ends at CHRIST, and at least one answer there tells the gospel | checked |
| No longer than six exchanges | checked |
| **Smallest:** no two rows at a node give one reply, and no row is there that no one has been heard to say | checked against `sayings.json` |
| **Complete:** every saying on record has a row | checked |
| Support is a primary source: Scripture, or the group's own first books. For Muslims, the Qur'an before the hadith | checked |
| Any sound hadith may be used. One outside the six books is listed under the page's sources as graded sound, with who graded it | checked, but for the grader's name |
| A warning sits on the node where the trainee could slip (**Avoid**), and in no section of its own | no code can check it |
| The page ends with its sources to show him and what his side says, each link read | no code can check it |
| A sound inference is said plainly: a line is not weakened only because no report uses the words | no code can check it |
| The trainee's lines say "Muhammad", not "the Prophet", and grant nothing we deny | no code can check it |
| The page is the whole SOP. Nothing extra is written beside it for him to read | no code can check it |
| The tree is as short as holds: a side escape is a row, not a new node and not a reserve note | no code can check it |
| Words in inner quotation marks stand in a verse named beside them | checked for the Bible and Qur'an, not for hadith |
| The strongest argument is used, and the reply is fair and answers him | no code can check it; a hostile role-play and an independent reviewer do |

## What sits where

| Shared base, one for a group | Topic tree |
| --- | --- |
| Which sources they receive, and in what order | The point, in two sentences |
| What reaches them, with its evidence | The nodes and answers |
| What to do at any point: hurt, "ask my imam", a change of subject, no time | Warnings on each node; side escapes as rows |
| How to judge anger (#623) | |

The method (how to ask, listen and return) stays in the method SOP, over every group.

## Three forms, one tree

The same tree was written three ways, and each was put in a throwaway copy of the repo with one word of Mark 10:16 changed.

| | A. Markdown file | B. JSON file | C. Rows in the response bank |
| --- | --- | --- | --- |
| The repo's Scripture check (`checks.py`) | lists the changed word | **misses it** | lists the changed word |
| The site's tests (59) | 59 pass | 59 pass | **1 fails** |
| Read by a person | yes, on a phone | no | only by jumping between rows |
| What the coach would load | the topic chosen | the topic chosen | every topic, at every sitting |

**The owner picked A on Dec 29, 2026.** B needs the Scripture check extended and a second file for people to read. C breaks a site rule and grows every sitting. In A and B the topic file still needs its line in the repo's README, which `checks.py` asks for.

For size: the coach now loads about 128,000 characters of Islam's own material. This tree and its base come to about 11,000.

## How the coaching would refer to a topic's SOP

Design only; no site change is made here.

1. Each entry of `PRACTICE_TOPICS` (`site/src/practice.ts`) names its tree file beside its `rows`.
2. When a trainee picks a topic, the coach loads the group's base and that one tree. The practice **member** never sees either: he plays from the bank's rows, as now, so he can't play to the script.
3. The coach follows the trainee's place in the tree. A trainee may use his own words and order; what counts is whether the point was made and its source was true.
4. The feedback names the place where the talk stalled, and gives the reply and reference from that row. For example: "He said 4:6 sets the age. You left it. Say that 4:6 is about an orphan's property and forbids no one to marry sooner (Q 4:6; 65:4)."
5. A saying that no row answers is recorded, so that the tree can be mended from it.
6. Pages are for practice conversations only. Training keeps one SOP for each group (the owner, Dec 29, 2026). No group's SOP is replaced for now (Dec 31, 2026).

## How each tree is made

1. Write the point, and find the strongest primary source for it.
2. Collect real answers, each with who said it and where. Write rows only for these.
3. Draw the tree and run the checks.
4. **Attack it.** An agent that hasn't seen the tree plays the hardest members, while another holds the trainee's side with only the tree. A third, who built nothing, reviews every reply against its source. Mend, and go again until nothing new is found.
5. The doctrine check, and the owner's yes at the release.

## Answers proposed to #622's open questions

- **Which topics?** The site's 34, and those added from #616.
- **Training or practice?** Practice only. Training keeps one SOP for each group (the owner, Dec 29, 2026).
- **The present template?** It stays, for the one SOP that training uses. The page is a second form, for practice.
- **The response bank?** It stays. New sayings for a page go in a list for practice beside it, since training reads the whole bank.
- **How many witnesses?** One exact source is enough for a question. A claim needs two.
- **When he isn't ready?** CHRIST has a "Not now": a sentence of the gospel, Mark to read, and prayer.
- **The drafts (#590, #596, #599, #595)?** Leave them as they are, and convert them after the form has proved itself.
- **The order?** One topic first, used and corrected, then the rest of Islam, then the other groups. Not all 34 at once.

## Anger (#623)

The four questions are in `a-markdown/base-islam.md`. They judge what the trainee did, not how the member took it. If accepted, they would replace the word "angers" and Koukl's line in `SKILL.md` ("Measuring the trainee") and Koukl's line in the method SOP, and be added to the rubric in the training plans. The test `fails-a-round-on-character` would still fail its trainee, who mocks. A second test is needed: a member who leaves angry at a true, kind word, and a trainee who passes.

## What was tested on this topic

- **The checks:** no fault in the tree in any of the three forms. Of 16 faults planted on purpose, all 16 were caught.
- **Role-play:** four members played by an agent that hadn't seen the tree (a Qur'an-only man, a street debater, a wounded ordinary Muslim, an academic), in four rounds on earlier wordings. All four kept talking. The three who were asked the question at N3 granted that 65:4 supposes a consummated marriage. The same three were asked the question at N4, and all refused the man at the mosque. The fourth asked by what standard, and agreed to hear about Jesus.
- **An independent review** found faults in the third wording, among them a missing answer at N3 and a weak reply on the word "women." They are mended.

## What is weak or not shown

- **The wording as it now stands has not been role-played again,** the opening question the owner chose on Dec 29, 2026 included, and no one has tried it on a real person.
- **Q 65:4 doesn't say "girls."** Its words take them in, and Bukhari read it so, but some Muslims read it of grown women. The argument is weakest with a Qur'an-only Muslim who holds that 4:6 sets an age.
- The point claimed is only that the verse has no word against it. It isn't that the Qur'an commands it.
- He may answer that the Bible has no such verse either. That is true of an explicit ban, and the tree grants it.
- No Shia saying was found that could be verified. The Numbers 31 saying is known only from an article's title.
- `sayings.json` holds what was found in one search, so "complete" means complete to that list.

## Files

| File | What it is |
| --- | --- |
| `a-markdown/muhammad-and-aisha.md` | the SOP, and the true copy of the tree |
| `a-markdown/base-islam.md` | the shared base for Muslims |
| `b-data/`, `c-bank-rows/` | the other two forms, written from A by `python3 trees.py --build` |
| `trees.py` | the checks; `--faults` plants the 16 faults |
| `sayings.json` | what people have said, with who and where |
| `quran-verses-used.json` | the Qur'an verses used, from Itani's own file |
