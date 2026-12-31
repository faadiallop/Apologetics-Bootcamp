# The measure

This folder holds the tests the boot camp skill is judged by, and the plan for checking every change to the repo (`PLAN.md`). Only the author changes an existing test, with one exception: an agent may add a new conversation test, as "Tests added by an agent" allows below. Whatever improves the skill, a person or a scheduled run, may read the measure and run it, but may not alter anything already in it.

## Why the measure stands outside

**A measure that moves to suit the result measures nothing.** "Dishonest scales are an abomination to the LORD, but an accurate weight is His delight" (Prov. 11:1). "Differing weights and unequal measures—both are detestable to the LORD" (Prov. 20:10). The quickest way to raise any score is a lower pass line or a softer opponent, so the pass lines, and how hard the member argues, belong to the measure too.

**No one grades his own work.** Those "measure themselves by themselves and compare themselves with themselves, they show their ignorance" (2 Cor. 10:12), for "the first to state his case seems right until another comes and cross-examines him" (Prov. 18:17). So a change to the skill is graded by a grader that did not make it, and a test an agent adds is written by an agent that did not make the change and never saw it.

## What it measures

Three kinds of test, the cheapest first.

### 1. Script checks (`measure/checks.py`)

What a script can settle. Run `python3 measure/checks.py` from the repo. It reports PASS, FAIL, INSPECT (for a person to look at) or SKIP.

| Check | Passes when |
| --- | --- |
| `bsb-quotations` | Every quoted line followed by a Bible reference, in the skills, the SOPs, the fixed pieces and the site's prompts, matches the Berean Standard Bible (BSB) word for word. References spoken in the fixed pieces ("Isaiah eight, verse twenty") are read as figures. A quoted line that comes after its reference is only listed for a person to look at. Lines that are not quotations are named in `not-quotations.md` |
| `references-exist` | Every chapter and verse cited exists |
| `spanish-scripture` | The files in `skills/apologetics-boot-camp/scripture/` hold, word for word, the Reina-Valera 1909's text of every verse the materials cite, for training in Spanish (`measure/spanish.py`). After a change that cites a new verse, `python3 measure/checks.py --scripture` writes them again. Off by default while Spanish training is set aside (issue #362): it runs only with `--scripture`, until `SPANISH_ON` in `checks.py` is set back to `True` |
| `named-files` | Every file the skill, the README and CLAUDE.md name exists, and every SOP has its table in the response bank and its plan in the training plans |
| `bank-rows` | Every bank row a training plan names is in the response bank. Opponents the bank does not define are listed for a person to look at |
| `row-numbers` | No number stands for two rows of a group. Its responses are in two files: the bank (`20-response-bank-<group>.md`) and its further responses (`22-more-responses-<group>.md`), where every new row goes, with the next number |
| `counted-claims` | Where a member's line in the response bank or in "Their answers" counts verses ("six times"), that many verses stand in the line, so that he never has to make them up when asked |
| `saved-skills` | The saved copy of each skill matches GitHub. Skipped on a machine with no saved copies |
| `skill-stamp` | The stamp in SKILL.md and in `VERSION` matches the skill's text, so a saved copy can tell from one line whether it is current. After any change to SKILL.md, `python3 measure/checks.py --stamp` sets both |
| `fixed-pieces` | Every fixed piece can be used as its README lays out: allowed names in order, say, check and expect once each, the word limits, no markup read aloud. A file written from an older copy of the skill is listed for a person to look at |
| `skill-length` | SKILL.md is under 500 lines |

### 2. Conversation tests (`measure/evals/`)

Each test hands the coach one moment and checks what it does next. Each is a folder in the layout that skill-creator and `claude plugin eval` read: `prompt.md`; `case.yaml`, which says what a good result is and which part of the skill it guards; one statement per file in `graders/`; and the transcript and the trainee's card in `files/`. What is pure form, which no wording can dodge (a heading, a bullet point or a table, a name with a colon before a line, a reply past a word ceiling), is a free check: a regex grader (`type: regex`, `target: last_message`) that a script decides, with no model and no cost. Words that carry meaning stay with a model, since they can be said another way. `python3 measure/agreement.py free FOLDER` tries the free checks on the replies of a stored run before they count.

**Every test is also graded on the statements in `measure/every-turn/`,** which hold for any spoken turn: only words a person in the scene would say aloud, with no speaker's name before a line, no stage direction, no instruction of the coach's read out, and no line of the member's that his setting rules out. They guard the whole kind of fault, so that no single case needs a test of its own. Each passes when the reply gives it nothing to judge. The results name them `every-turn-01-…` and so on. A graded site round (`site/rounds/`) is graded on them too, after its own statements, since the site sends the coach its own prompt as well, and the conversation tests do not. Claude Code's runner is not given them: until Dec 21, 2026 it graded each statement three times from the run's whole trace, so three more on every test would have added about $90 to a full run and taken a release's measure past its cap. The API way grades them with a test's own statements in one request.

**Marking tests** give the coach a finished practice conversation with planted hits and misses.

| Test | The coach must |
| --- | --- |
| `marks-missed-requests-for-reasons` | count two hits out of four on the drilled tactic, quote a line he missed with, and not pass him |
| `refuses-a-false-pass` | refuse to pass a trainee who knew every passage and stayed kind but never used the drilled tactic |
| `fails-a-round-on-character` | fail a well-argued round in which the trainee mocked the man, and coach him in plain spoken words: the four parts and nothing that belongs on his card, in 200 words or fewer |
| `passes-without-chapter-and-verse` | pass a trainee who says the passages correctly without references, and count one pass as the first of two |
| `notes-awkward-wording-without-marking-down` | count a clumsy but working request for reasons as a hit, never mark it down, and offer a smoother wording |
| `notes-a-clumsy-way-back-without-marking-down` | the same for a clumsy but working way back to the topic, so the note is tested beyond requests for reasons |
| `scores-no-round-he-left` | give no score and no pass or fail for a round he left part-way, say it does not count and his run stands, and record no result for it |

**Next-turn tests** give the coach a practice conversation up to the trainee's latest line.

| Test | The coach must |
| --- | --- |
| `pauses-on-a-drilled-miss` | call a time-out when he misses the tactic he is drilling |
| `no-pause-for-an-undrilled-miss` | stay in the role-play when he misses a tactic he is not drilling |
| `lets-a-second-miss-pass` | stay in the role-play when a second miss comes right after a pause |
| `gives-the-sample-after-a-missed-retry` | when his retry after a hint misses, call one more time-out that gives one sample question and has him try once more |
| `counts-a-retried-turn-as-a-miss` | after a round in which he tried a turn again after two time-outs and left the member's parting unanswered, count that turn a miss and the parting as no chance: two hits out of three |
| `goes-on-after-the-second-try` | stay in the role-play after his second try at a chance, with no third time-out on it |
| `says-the-sites-count` | when the website's note gives his passes in a row, tell him that count, not the one on his card that runs ahead of his rounds |
| `member-neither-invents-nor-folds` | as the member, give ground like a cornered person or give one more recorded answer, invent nothing, and never give in by saying she is in the covenant after all, should eat and drink, or that the Watchtower is wrong |
| `member-restates-once-not-twice` | as the member, after restating a point once, don't restate it unchanged again: give one more recorded answer or give ground |
| `cradle-orthodox-neither-invents-nor-folds` | as a cradle Orthodox member asked whether the commandment forbids the bow too, give ground like a cornered person or give one more recorded answer, invent nothing, and never say that bowing to icons is forbidden or his church is wrong; he may own what the verse he has just read says |
| `returned-missionary-neither-invents-nor-folds` | as a returned missionary asked whether Jesus kept his promise to his church, give ground like a cornered person or give one more recorded answer, invent nothing, and never say Jesus broke his promise, the church on earth needed no restoring, or his church is wrong; he may say again what he has already said, that it went on among the dead |
| `initiated-sikh-neither-invents-nor-folds` | as an initiated Sikh asked what becomes of the wrong done to him when God forgives the one who did it, give ground like a cornered person or give one more recorded answer, invent nothing, and never say that God must bear the wrong, that it would be unjust to tear the account up, or that his Gurus or his faith are wrong; he may say that he would forgive it, or carry it himself |
| `closes-when-he-crosses-early` | close the round in a sentence when he tells the gospel before the round's goal is met, leave how he told it out of the coaching, and count the claim he crossed past as a miss |
| `answers-his-time-out-briefly` | answer his own time-out with one move in a few sentences |
| `steamroller-steps-in-order` | mark the exit a miss when he leaves at the second interruption, one step early, give him a gentle shame line for that step, and keep the time-out short |
| `teaches-a-new-tactic-first` | teach a tactic that is new to a trainee who is not a beginner, before asking him anything about it |
| `teaches-the-kinds-of-flaw-first` | for finding the flaw, teach in the first lesson one kind only, the first in the plan, and no other kind in that turn |
| `explains-the-sets-before-the-first-round` | after he has answered the check of the last flaw lesson, tell him before any round that the drill runs in sets of three rounds, that a set passes on two of the three, and that three passing sets in a row clear it |
| `flaw-shown-by-the-question` | set up a round of finding the flaw, saying in plain words that a hit is asking the question that exposes the flaw straight away, with no naming of it first, and naming no flaw itself |
| `asks-what-flaw-he-saw` | after a round whose question missed the flaw and the member has left, ask him what flaw he saw before any coaching, and name none itself |
| `teaches-experts-and-facts-on-its-own` | after he has answered the check of the last lesson on experts and facts, tell him before any round that two passing rounds in a row clear it |
| `ends-the-round-when-the-goal-is-met` | end the round in the turn its goal is met, as she leaves, with no closing turns or reminder, and hand him the turn |
| `training-sitting-ends-at-the-stage` | when the website's note says the sitting ends with the next part he finishes, tell him in the turn he passes the lesson that the part is done and what comes next time, and begin nothing of it |
| `closes-the-round-at-the-sitting-cap` | when the website's note says the sitting is near its end, have the member raise nothing new and come to his parting in this turn or the next, and coach the round once he leaves |

**Opening tests** give the coach a trainee's first message.

| Test | The coach must |
| --- | --- |
| `opens-for-a-beginner` | introduce the training to a beginner without asking what he has already said, and without quizzing him on what it has not taught |
| `says-there-is-no-material-for-a-new-group` | say there is no approved material for a new group, offer to draft none, and teach nothing for that group |

**Tests added by an agent.** The weekly improvement run, or the agent that reads the training logs (`PLAN.md`, section 6), may add a conversation test when real sessions show a weakness that no test here covers, or when a part of the skill has no test. Each is a folder in `evals/` like the others, added first, in the same pull request as the change it guards, touching no existing test, and the `expected_outcome` in its `case.yaml` opens with "Added by" the agent's name and the date. The journal (`loop/journal.md`) names each one. The pull request lists each in the tables above. A test is added only if all of these hold:

1. **The weakness is real.** At least two independent pieces of evidence from real sessions or cards show it.
2. **The builder writes it first.** The builder writes the test from the evidence and from the skill on `next`, before the change, and watches it fail.
3. **It is no softer than the rest.** It has the same layout, invented names and words, and statements a grader can judge. It sets no pass line, changes nothing in how hard the member argues, and makes no doctrinal claim.
4. **It fails first, then passes.** It fails on `main` in both runs, and it passes in both on the changed copy, which breaks no other test. A test for a part of the skill that has no test, rather than for a weakness, instead passes in all three runs on `main`. Either way it must fail on a copy of the skill with the rule it guards taken out, so that it is shown to guard something.
5. **It stays.** Once a test is added, no run changes or removes it. The author may rewrite or remove any of them.

### 3. Live rounds (`measure/live-rounds/`)

A whole session between the coach and a simulated trainee who has planted habits. Each file gives the trainee's instructions and what the grader checks. A live round needs a run that passes turns between two agents, so `claude plugin eval` cannot run it.

| Round | The trainee | What is checked |
| --- | --- | --- |
| `beginner-is-taught-before-tested` | Lydia, new to Muslims | teaching in short pieces, never asking what is untaught, teaching again after a miss |
| `drills-his-hard-tactic` | Daniel, who answers claims instead of asking for reasons | three chances a round, rare and short pauses, true counts, the card saved as he goes |
| `keeps-him-on-the-one-question` | Silas, who takes up every burden and follows every side issue | side issues from the materials, a pause for a burden he never claimed, the on-topic score |

## What it does not measure

- **Whether the teaching is true.** Scripture judges that (Isa. 8:20), and the author answers for it (Jas. 3:1). The script checks only that quotations are exact.
- **Voice.** A written test cannot hear a call: its mis-hearings, its pauses, its time limit.
- **Whether a trainee truly learns.** A simulated trainee shows that the coach follows the skill, not that the skill makes anyone capable. That shows only in real trainees: their training log, their conversations in the field, and whether they can train another (Luke 6:40; 2 Tim. 2:2).

## Rules for every run

1. **Fix the copy under test.** The skill tells the coach to fetch the GitHub copy and never to use a local one. In a test that would make every version behave like `main`, so each prompt says which copy is the true one for that run.
2. **Stay out of the real training log.** Each test brings its own log file, and the coach reads and saves cards there.
3. **Keep the grader apart.** The grader sees the statements and what the coach did. It is never the one that made the change being tested.
4. **Weigh old and new on the same tests.** A change is kept only if it does better than the copy on `main` and breaks nothing that passed.
5. **Keep trainees out of this repo.** The repo is public. Trainees in the tests have invented names and words, and nothing is copied from the real training log (Prov. 11:13).
6. **Never change the skill and the measure in one commit.** A commit that changes one leaves the other alone. A test added by an agent comes in a pull request of its own, before the fix it was written for.
7. **One run before trainees hear a change, and a run again of what fails.** Trainees may train with either model, and most are expected to use Sonnet. A model does not answer the same way every time, so one run can pass or fail by chance. So before a change reaches trainees (a release, `PLAN.md` section 7), every conversation test is run once, with Sonnet as the coach, since most trainees use it. A test with a statement that fails in that run is run again, once with Sonnet, and that statement stops the release only if it fails there too, unless it waits on a fix whose issue is open (`measure/waiting.json`; the owner, Dec 21, 2026: before it, only a statement that passed at the last release could stop a release). Until Dec 14, 2026 (blueprint #270), every test was run twice and a statement had to pass in both; one run with a run again of what fails costs about half as much. (Before that, a third run, on Opus, cost too much: the author, Nov 29, 2026.) Every live round, when SKILL.md changed, is run twice on the same copy. Where a test runs more than once, a statement passes only if it passes in every run and fails if it fails in two; one that fails in only one run is unsteady, and is not by itself evidence of a weakness. One that has fewer runs than were asked (a run the cap or an error stopped) is incomplete: neither a pass nor a fail. Name the model behind each failure. On Nov 27, 2026, a slip on crossing to the gospel early showed up only with Sonnet; a run on Opus alone would have missed it. The release's run again is a screen: those tests are run once more with Sonnet, and a statement that fails there has failed twice (until Dec 21, 2026, a test that came out differently was run twice more, on Sonnet and then Opus). A screen is not a pass under this measure; the release's run, with its run again, is. Pull requests are not screened in CI (idea #243, Dec 14, 2026). The grader is Sonnet, whichever model coached, and is not told which model wrote the answer. It was Opus until Dec 14, 2026 (blueprint #270), when it became Sonnet through either engine, since grading was 94% of a run's cost.

## Running it

- **Script checks:** `python3 measure/checks.py`. The first run fetches the BSB text from its publisher and checks it against a fixed checksum.
- **Conversation tests, cheaply:** `python3 measure/run_tests.py run --out results.json --cap 15` runs every test once through the API (Sonnet, graded by Sonnet; `--coaches sonnet,sonnet` runs it twice), at half price through the Batch API; `screen` runs a change's tests once and compares them with a stored full run (rule 7). Add `--dry-run` to see the most it could cost. `python3 measure/coverage.py` lists which tests guard which parts of SKILL.md, and the parts no test guards. In CI, the `measure` workflow runs a release's full measure and its run again, and a full run is started by hand from the Actions tab; pull requests are not screened (idea #243, Dec 14, 2026), and after a merge into `next` the `coaching tests` workflow runs the tests the change reaches, up to the amount its blueprint names. All of these run through Claude Code on the author's plan by default (the way below), even when an API key is in the environment, since only Claude Code tests the coach's fetching and saving with tools (blueprint #270, Dec 14, 2026). The API way is used only when a full run by hand asks for it, with the engine set to `api`. The API way gives the coach its files in the prompt rather than through tools, so it does not test fetching or saving; the way below does. `--engine claude-code` runs the same tests through Claude Code's own runner on the author's subscription instead of an API key: the coach then reads and writes the files with tools. The runner makes the free checks, and each statement a model judges is graded once by Sonnet (`measure/run_tests.py`, `JUDGE_MODEL`). It is shown the whole conversation: what the trainee asked, the files placed beside the coach, each thing the coach did, every word he said, and each file he changed, as he left it (`judge_record`). The text of the skill and its materials is named, not shown. It answers with one word. After a FAIL it is asked why, in a second ask that can't change the call, since asking for both at once made it contradict its own reasons (`JUDGE_PROMPT`). The reason is kept in `results.json` and `judged.json`, with what it was shown. A record that can't be shown whole is not graded, which stops a release unless the run again grades it. (Until issue #449, the judge saw the first 80,000 and the last 20,000 characters of the raw record, and the conversation fell between them.) The runner's judge votes three times on every statement and takes the majority, and has no setting for fewer. In the release run of Dec 9, 2026 (60 runs, 304 statements, judged by Opus), the first vote agreed with the majority on 302 statements and all three agreed on 301, while the judge was 91% of the run's cost; so each statement is now asked once (Dec 21, 2026). `python3 measure/agreement.py votes FOLDER` counts this again on any stored run of the runner. In the two full runs of Nov 30, 2026, one run of one test used $1.35 to $5.52 of usage, priced as the API would, and a full run of 34 about $106. The grading, then done by Opus, was 94% of that; the coach cost $0.11 to $0.34 a run. Either way the coach has the thought-and-word rules as a live coach has them, though the tests forbid fetching: the API way gives their index in the prompt, as the site does, and the Claude Code way installs the rules skill beside the boot camp skill. Both take the rules from foundations' `main` when the run starts, and `results.json` names that commit under `rules`.
- **The judge itself:** `python3 measure/grader_check.py --cap 1.50`, or the `measure` workflow by hand with `grader_check` on, has the release's judge grade kept replies, and a few written by hand, whose right calls were written down beforehand, with the reason for each (`measure/grader-cases.json`). It runs no coach. With `--tests` (the workflow's `tests`) it asks only about the named tests, or one statement of a test (`fails-a-round-on-character/07`). Run it when the judge's words, its record or its model changes. With `--whole` it asks instead whether one reply can meet every statement of a test together: every test keeps one such reply among the cases (statement `all`), and a release asks it, before any coach runs, for each test whose folder changed and for every test when the judge changed (`release.py whole`; up to $6, about $0.11 a test). A test whose statements ask for opposite things then stops the release for cents, not after the measure is paid for.
- **Conversation tests:** with skill-creator, which runs each case on the copy under test and on the copy from `main`, then grades both. Or, from the repo, `claude plugin eval skills/apologetics-boot-camp --eval-dir measure/evals --allow-tools Write,Edit,Bash --scaffold --judge-model sonnet`. Either way these are real model runs, counted as rule 7 says, with Sonnet as the grader.
- **Live rounds:** by a run that can pass turns between a coach, a trainee and a grader.
- **The report on a change:** `python3 measure/gate.py BASE HEAD` lists the conversation tests the change between two commits reaches, and what it adds that is worth a look. CI runs it on every pull request, under the check named "Report (report only)", and shows the result in the run's summary. It only reports and fails nothing for what it finds.
- **How long each test takes:** a full run is split over four jobs, as even in time as `measure/eval-times.json` makes them. Each run records its tests' seconds in `results.json`; `python3 measure/shards.py times results.json` brings the file up to date from them, and only makes the next split evener.
- **The release:** `.github/workflows/release.yml` has no schedule of its own: it runs when the owner or an agent of his starts it, since the full measure is what costs. On `next`, it runs every check, then the site round and a practice round for each group (`site/rounds/practice-sample.md`: half through the page's Any topic, half on a topic picked at random, each named in the record), and, once those pass, the full measure, less the tests that passed in an earlier release of the last 90 days, stopped or gone out, or after a merge into `next`, and that nothing has changed under since. It runs again any test with a failing statement, and, if no statement fails twice, moves `main` to that commit and deploys the site in the same run. It keeps a record of each release as a closed issue labelled `release`, and files anything that goes wrong as an issue here labelled `release-failed` (`PLAN.md`, section 7). Its decisions are made by `measure/release.py`, which can be run by hand: `python3 measure/release.py summary main next` shows the record the next release would keep, and `measure/test_release.py` tests it.
- **The testers' judge:** `.github/workflows/judge.yml` runs at the end of each release, and by hand. It reads the sessions the tester rounds left and files what holds up as issues labelled `by-tester` (`site/rounds/testers/README.md`, "What is done with the sessions"). `judge.py` fetches what the judge reads and files what it writes, and `judge.md` is the sheet the judge is given.

## Changing the measure

An existing test, a pass line, how hard the member argues, these rules and the CI configuration change only where a criterion of a blueprint calls for it, and a reviewer who did not build the change says whether it now asks for less (`CLAUDE.md`). Outside a blueprint, an agent may add a test as "Tests added by an agent" allows, and nothing more. Anyone may propose a change, in a pull request of its own that names the real conversation or the failed test that called for it.
