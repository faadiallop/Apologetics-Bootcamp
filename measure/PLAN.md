# Plan: verifying every change so it can merge itself

The plan for checking each change to this repo well enough that it can merge without the author, and for the agents that will propose those changes. The author approved it on Nov 27, 2026; an independent review the same day changed it in the ways noted at the end. On Dec 11, 2026 the author's settled decisions replaced the sorting of changes into classes with one rule for merging (section 2). The build order says what is done. Section 11 records where the boot camp is to go next: an app for Android or iOS.

## 1. Merging is not publishing

The skill tells every coach to fetch `SKILL.md` and `sops/` (each group's materials, its fixed pieces among them, in a folder of their own) from the `main` branch at the start of each session (`SKILL.md`, "Always use the GitHub copy"). Saved copies on phones do the same: when `main`'s `VERSION` differs from their own stamp, they fetch `main`'s `SKILL.md` and follow it. So whatever is on `main` reaches every trainee in his next session.

So **`main` becomes the release branch, and changes merge into a branch called `next`.** Nothing reaches `main` except through a release (section 7), and every link in the skill, and every saved copy already on a phone, keeps working unchanged. This does what the `live` tag in the first draft was for, without changing a URL.

No check can approve whether the teaching is true. The measure says so ("What it does not measure"): Scripture judges that (Isa. 8:20), and the author answers for it (Jas. 3:1). Checks can show that a change is well formed, quotes Scripture exactly, breaks nothing and coaches better. So the plan:

- **merges a change into `next` when its checks pass and its review has nothing left to mend** (section 2);
- **runs those checks as cheaply as they can be run** (sections 3 and 4);
- **publishes only through a release that passes every check and the measure** (section 7), which only the author starts. That is where he answers for the teaching; a weekly digest shows him what merged in between (section 2).

## 2. When a change merges

Since Dec 12, 2026, who may merge follows the one merge rule for all the author's repos, in the `domain-principles` skill of faadiallop/foundations ("Who merges a change"). Since Dec 23, 2026 that rule counts this whole repo as machinery, its teaching, its existing tests and its CI configuration included (the author's decision), so nothing here waits for his yes but a release and a claim that a doctrine check leaves unsure. Three things stand where that yes stood: a reviewer who did not build the change, the checks, and a weekly digest that lists what changed in the teaching and in the tests (`.github/workflows/mason-digest.yml`). These are the author's settled decisions on what that rule leaves to this repo:

1. **Changes merge into `next`.** `main` moves only by a release (section 7).
2. **There is no size cap.**
3. **No check fails a skill change for lacking a conversation test.** The report of which tests reach a change (`measure/gate.py`) is a report only. Every criterion in a blueprint names its cheapest proof.
4. **The builder writes the tests, first, in the same pull request as the change.** There is no separate test writer and no test-first pull request.
5. **The tests and checking code already on `next` judge every pull request.** New tests come with the pull request and join the standing set when it merges. Where a pull request must change one of them, a reviewer who did not build it judges that change (section 3). This is why no one grades his own work: "he that is first in his own cause seemeth just; but his neighbour cometh and searcheth him" (Prov. 18:17).

**Who opens the pull requests.** GitHub does not let a person approve his own pull request, and Claude's cloud sessions push and open pull requests as the author's own account. So the agents' pull requests are opened by a GitHub App, "bootcamp-agents": an agent pushes its work to a branch named `agent/...`, and a workflow holding the App's key opens the pull request in the App's name. The App can write branches and pull requests, but cannot change `.github/` (it has no permission over workflows) and cannot update `main`. His own changes he merges himself, as a bypass of the branch rules on `main`. A second App, used only by the release (section 7), is the only other thing allowed to update `main`.

## 3. The checks, cheapest first

**A. May this PR merge itself at all?** It was opened by the agents' App (section 2); a PR from anyone else, or from a fork, never merges itself. No history was rewritten. A secret scan finds nothing. It makes one change.

**Keeping the checks honest.** A PR could change the CI or the checks themselves to let itself through, or to read the secrets CI holds (the API key, the name hashes). So a check on every PR names each test, checking script and CI file already on `next` that the PR changes, and the reviewer, who did not build it, says of each whether it now asks for less (`CLAUDE.md`). That check runs from `main`'s copy of its workflow and of `measure/`: GitHub takes a workflow of that kind from the default branch, whatever branch the PR targets, so a change to either takes effect only once a release has moved `main`. The jobs that need a secret run only in a protected GitHub environment that a PR's own code cannot reach.

**B. Script checks** (`measure/checks.py`; no model; seconds)

- The checks listed in the measure's README: BSB quotations (now including the fixed pieces and the site's prompts), references, named files, bank rows, the stamp, the fixed pieces and the skill's length.
- **Compared with `next`.** Some checks report INSPECT: something a person should look at, which a script cannot judge. An INSPECT item that the change brings in blocks it from merging itself.
- **Additions only, where records must not change.** In the journal, the harvest log and the response bank, no existing line changes and no row is given a new number, since the training plans cite rows by number.
- **Protected text untouched.** Lines carrying Scripture, approved fixed files, and the `Status:` lines of the fixed files.
- **Links and planted instructions.** No new web address outside a list (the Bible text's source, this repo, the harvest's sources), and no new text that tells the coach to fetch, ignore or obey something. A word filter is easily dodged, so this check only catches the careless; review E is the real guard.
- **Privacy.** No email addresses or phone numbers, and no real trainee's name. The names are kept as scrambled codes (hashes) in a CI secret, refreshed from the site's list of users, since the repo is public (measure rule 5).
- **Test layout.** Every test folder has `prompt.md`, `case.yaml`, `graders/` and `files/`, and the README's tables list every test.

**C. The site** (when `site/` changes): `npm run typecheck`, `npm test`, `npm run check-bundle`. Deploying stays a separate step after release.

**D. The measure** (at each release, not on each PR): section 4.

**E. Independent model reviews,** each by a fresh agent that never saw how the change was made: one against the thought-and-word rules; and one for planted instructions, which reads every new line of untrusted text (above all, member's words in the response bank). They report on the pull request. They are not conditions for a merge (section 2). The doctrine check is a condition: since Dec 23, 2026 (the author's decision) the reviewer of a change to the teaching holds each claim in it against Scripture and the theology principles, and the change does not merge while a claim contradicts them or is unsure (`CLAUDE.md`, "Doctrine check"; `measure/standing.py` holds the pull request). A script can tell that the check was written down, not that it was done well.

**The merge rule.** A change merges when every check that applies passes and two independent kinds agree: the scripts (B) and the reviewer for the skill, with the measure (D) judging it again before any release; or B and the site checks (C) for the site. "At the mouth of two witnesses, or at the mouth of three witnesses, shall the matter be established" (Deut. 19:15).

## 4. Running the measure for as little as it can cost

The conversation tests are an evaluation: they run the coach on the author's plan and a model grades its statements, so each run uses real usage. They run at each release, not on each PR.

**No screen on each PR** (idea #243; the author's decision, Dec 14, 2026). Until then each PR that changed the skill's text ran the tests it could reach once and compared them with a stored full run. It was dropped because it repeated the release's measure, needed a full run started by hand on the target branch before it could compare anything, ran `main`'s copy of the tests (so a test the PR added never ran), and passed when a run did not finish. The release judges a change to the teaching before trainees hear it. Since Dec 23, 2026 the tests a change reaches also run once after it merges into `next`, up to the amount its blueprint names (`.github/workflows/coaching-tests.yml`). `measure/coverage.py` still reports which tests a change can reach, so a failure at release can be traced to the change that caused it.

**At each release, the full measure:** every test once, with Sonnet, graded by Sonnet; a run again, once with Sonnet, of each test with a statement that fails (section 7); and the live rounds when `SKILL.md` changed. This also catches two changes that each passed alone but clash together.

**How the calls are made.** The release's full measure and its run again go through Claude Code's own runner on the author's plan, even when an API key is present, since only Claude Code tests the coach's fetching and saving with tools; Claude Code is not handed the key, which it would bill instead of the plan (blueprint #270, Dec 14, 2026). The API way is used only when a full run by hand asks for it (the `measure` workflow's engine `api`). It is a small program that sends each test straight to the API, as the site's coach does (`site/src/anthropic.ts`), instead of a full agent session per test. The skill and one group's materials come to about 50,000 tokens, the same for every test of that group, so they are held in the API's cache; rereading cached tokens costs a twentieth of the normal price on Sonnet 5.5 and Opus 5.5. The runs go through the Batch API, which charges half price for answers no one waits on; inside a batch, cache hits are not guaranteed, so the saving is less than the two together suggest. The API way therefore does not test fetching from GitHub or saving cards; Claude Code's runner does. The coach runs at "low" effort, as the site's coach does, since most trainees will train on the site (the author, Nov 27, 2026).

**Spending.** By file sizes and list prices, one test with its grading should cost a few cents, a PR touching five tests under a dollar, and a release a few dollars. These are estimates; the first release measures the real figures. Before it sends a batch, the program works out its most possible cost and refuses to send it over the cap (about twice the measured cost of that kind of run), since a batch cannot be stopped partway. A spending limit on the Anthropic workspace is the backstop.

**The statements every test is graded on.** The statements in `measure/every-turn/`, which hold for any spoken turn, are graded by the API way only (`EVERY_TURN_API_ONLY` in `measure/run_tests.py`): it grades them in the same request as a test's own, for a few hundred tokens. Claude Code's runner is not given them, because it graded each statement three times from the run's whole trace. As of Dec 11, 2026 that cost about $0.50 a statement a run, so three more on every test would have added about $90 to a full run and taken a release's measure past its cap. Since Dec 21, 2026 each statement a model judges is graded once, not three times (`measure/README.md`), so whether to give the runner these statements again can be weighed afresh. A graded site round is graded on them too (`site/rounds/run.mjs`).

## 5. Adding tests and checks automatically

No existing test or check is softened unless a criterion calls for it, and the reviewer says of each one changed whether it now asks for less (section 2). Within that, the rest runs by itself. The measure's README lets "an agent" add tests under these conditions, not the weekly run alone, for tests written outside a blueprint.

**Conversation tests.**

1. *What needs a test.* A coverage map, built from each `case.yaml`, lists every part of `SKILL.md` and the tests that guard it. A test is written for, in order: a change that had to be reverted; a finding from the logs with two independent sessions (section 6); a part of the skill no test guards.
2. *Written first, by the builder.* The builder writes the test from the finding or the criterion and the skill on `next`, before the change, and watches it fail.
3. *Proved before it counts:*
   - layout, invented names, and nothing copied from the logs;
   - it guards what it claims: on a copy of the skill with the guarded rule removed, it fails;
   - it fails on `next` in both runs when a fix is to follow, or passes in both when it guards a rule the skill already keeps; one that is to fail until its fix lands is marked in `measure/waiting.json` with that fix's issue, so that it does not stop a release while the issue is open (section 7);
   - two separate gradings of the same answer agree on every statement;
   - it sets no pass line, changes nothing in how hard the member argues, and makes no doctrinal claim;
   - it duplicates no existing test.
4. *Added in the same PR as the change,* touching no existing test. It joins the standing set when the PR merges, and the PR lists it in the README's tables.

**Script checks.**

1. A repeated finding that a script could detect becomes a proposed check.
2. It must pass on `next` (or flag only items already listed), raise nothing on the last twenty commits, and fail on a planted case of the fault.
3. A reviewer who did not build it reads its code.
4. It reports only (INSPECT) at first, and starts to block (FAIL) by itself after four weeks or ten PRs with no false alarm. A false alarm resets the count and tells the author.

## 6. The agent that reads the training logs

An agent will read what trainees' sessions leave and fix what it finds. The logs bring three new dangers: their text is untrusted (a trainee, or a member quoted in a round, can write an instruction into it); they are private, and the repo is public; and they pull toward softness, since what trainees find hard shows up as complaints.

**Four hands, not one.**

| Step | Who | Sees | Can do |
| --- | --- | --- | --- |
| Read | Reader | The site's logs | Read the logs, and write findings to the site's `findings` table, through a token that can do only those two things. Cannot push to the repo |
| Sort | Sorter (a script) | Findings | Decide each finding's kind and whether its evidence suffices |
| Fix | Fixer | The finding, and the skill | The test first, then one change, in one PR on a branch (section 5). Never sees the raw logs |
| Verify | CI and reviewers | The PR | Sections 2 to 4 |

A finding has a fixed shape: date, group, the part of `SKILL.md` it concerns, and two short fields for what the coach did and what it should have done. The short fields are still free text, so the sorter limits their length, and review E reads every finding before a fix is written from it.

The reader's token is limited so that the one agent that reads untrusted text can do nothing else even if it is misled; the owner token can also invite people and pause training. The `findings` table keeps findings after conversations are deleted at 14 days, so that two sessions weeks apart can both count, and so that a PR can name its evidence without putting trainees' words in a public repo. The author opens them from the owner's page.

**Kinds of finding.**

| The logs show | What happens |
| --- | --- |
| The coach broke a rule in `SKILL.md` | A PR with the test first, then the fix |
| A new objection or escape | A response bank row, the member's words only, from a public source; one drawn from the logs goes to the author as an issue |
| A site fault | A site fix with a test |
| The content looks wrong | An issue for the author, never a fix |
| Trainees find something hard | A note in the journal, never a fix |
| Anything that would change a pass line, how hard the member argues, or the measure | Refused, and noted in the journal |

**Evidence.** A fix needs findings from two independent sessions: two trainees, or one trainee on different days. One session counted twice is one witness. The test comes first, in the same PR as the fix (section 5).

**Further checks on these PRs.** No eight-word run of a PR file matches a stored conversation; the reader's side runs this, so the logs never reach CI. The PR names its findings by number. A fix that reverses a change made in the last eight weeks is not made; it goes to the author as an issue, so the skill does not swing back and forth. At most one fix per run, and none while another fix waits for release.

**Closing the loop.** After release the reader watches for the same finding. If it stops, the journal records the fix as confirmed; if it recurs in two independent sessions, the fix goes to the author with an offer to revert it. Every finding, fix and result goes in `loop/journal.md`.

**With the next change to `SKILL.md`,** take out what the skill still says of the *Apologetics SOPs* doc. It held a copy of the SOPs and a training log, and it was deleted on Dec 25, 2026, at the author's word.

- Under "Load the materials", the two sentences that send the coach to the doc when GitHub can't be read, and the same fallback in the test `asks-for-material-without-naming-the-fetch` (`case.yaml` and `graders/01-asks-her-to-paste.md`).
- In "Find his log", everything after that bold label and before "Look for it there" becomes: "His log is a record of his own titled "Boot camp training log," kept wherever this agent can save something and read it back next session: a doc or file in his own account (Claude's docs, Google Docs or Drive, Notion and the like) or the agent's own memory."
- The word "tab" for an SOP, in the overview, the methodology file and four groups' SOPs (search `sops/` for it).

They wait because a change to `SKILL.md` alone makes the next release run every test afresh. Until then the most they can cost is a wasted step: a coach who can't read GitHub may try the deleted doc before he asks the trainee to paste the material. Every test's `prompt.md` also names the doc, mostly to say not to open it; those lines may stay.

Trainees are not told that an agent reads their sessions (the author's decision).

## 7. Release: from `next` to `main`

1. **A release goes out only when the author starts one** (the author's decision, Dec 11, 2026, which removed the daily schedule; before it, a daily run prepared one at most once a week). When he starts the release workflow by hand, if `next` has changed, the run fixes on the latest commit of `next`, whether or not a release has gone out this week. It makes no model calls until it prepares one. Nothing is prepared while a failure of the release waits in the task queue (item 6), nor while `next` holds a change to the teaching that the author has not been shown before a release (his decision, Dec 23, 2026; `release.py unread`): he answers for the teaching at the release, so he is shown it first (`CLAUDE.md`).
2. **It asks first whether each changed test can be met at all:** one kept reply per test must pass all its statements together (`grader_check.py --whole`, cents a test), for each test whose folder changed, and every test when the judge changed; no coach runs until it does (the owner, Dec 23, 2026, after three tests were found to ask for opposite things only by paying for a release). **It runs the full measure** (section 4; four jobs side by side, evened out by the times of past runs, with one cap over all of them: `measure/shards.py`), the site round, a practice round for each group, and every script and site check on that commit. The practice rounds test practice mode on the real site: half the groups, a different half each release, start through the page's Any topic and the rest on a topic picked at random, and the record names each group's topic, so a failure can be run again on it (the owner, Dec 21, 2026). The training, practice and tester rounds run side by side, each in a job of its own, at most nine at once (`site-round.yml`). They come first, once the checks pass: the rounds cost about $0.50 and the measure about $30, so the measure starts only when they have passed, or were not needed because nothing the site bundles changed (the owner, Dec 22, 2026; before it, they ran beside the measure, and a round that failed stopped a release whose measure was already paid for). It makes a release about eight minutes longer, and a few more when the tester rounds run.
3. **A script decides whether it goes, not the author** (the author's decision, Nov 29, 2026, which removed the 48-hour hold window and the "go" and "hold" replies). It goes only if the checks, the site round and the practice rounds pass, the measure finished, and no statement failed twice. Each test runs once, with Sonnet (blueprint #270, Dec 14, 2026; before it, every test ran twice and a statement had to pass in both). One run is noisy: between one run and the next, several statements change with no change to what they test. So every statement that fails is run again once, on Sonnet (`run_tests.py screen`), and it stops the release only if it fails there too; a site or practice round that fails runs once more, a practice round on the same topic, and stops it only if it fails twice (the owner, Dec 21, 2026; before it, only a statement that passed at the last release could stop a release, and the run again ran twice more, on Sonnet and Opus, where a test came out differently). A test written before its fix, which must fail until the fix lands (section 5), is marked in `measure/waiting.json` with the issue of that fix, and does not stop a release while that issue is open; once it is closed, the mark no longer counts. The run again may cost $3 a test, and never less than $30. A release reuses every passing result of the releases before it, stopped or gone out (the owner, Dec 22, 2026; before it, only the last stopped run's own), and of the tests run after a merge into `next` (`coaching-tests.yml`; the author, Dec 23, 2026), for every test whose own folder is unchanged since the commit it was run at, when nothing every test reads changed (`skills/` outside the group folders, the plugin's manifest, `measure/every-turn/`, the runner and `measure/pins.json`) and no group it reads changed (`measure/test-groups.json`; a fix in one group's folder under `sops/` runs that group's tests again; `release.py reuse-plan`), and the record names what it reused. A test's newest result decides, so one that failed and passed only when run again is run again. GitHub stores each run's results for 90 days (`measure.yml`); a pass older than that, or whose results are gone, is run again, so no pass stands longer than that without a fresh run. The tester rounds run every other release, since they never stop one. Claude Code's version and the commit of the thought-and-word rules are pinned in `measure/pins.json`, and move only by a pull request. The checks cannot judge truth or wisdom; doctrine is the author's, and he answers for it when he starts the release (section 2).

   **It judges the coach it will put live** (blueprint #391). The first step reads the setting, `site/coach.json`, from the commit up for release and gives the run one name (`release.py name`): `sonnet` while training's coach is the one that ships, else `site`. With `sonnet`, all is as above. With `site`, the 42 tests that can be are asked of the site's own coach and the other three of Sonnet as before (`measure/ask_tests.py`); an earlier pass of one of the 42 counts only if it was asked that way of the same model, effort, thinking and helps, with nothing it reads changed since, the site's code and prompts included; and the release stops if one of the 42, or a round, was answered by another coach or does not say which. The script checks fail for any other setting than the one that ships until `main` holds these rules.
4. **It moves `main` in the same run,** and keeps a record of the release: an issue labelled `release`, opened and closed at once, with every change since the last release and the measure's results. Nobody need read it. The copies follow from it (item 5). The run then runs the testers' judge (`.github/workflows/judge.yml`), which reads the sessions the tester rounds left and files what holds up as issues in this repo, labelled `by-tester`; if the judge fails, the release stands and the judge files an issue here saying so.
5. **After `main` moves:** check that the stamp the coach fetches is the new one; deploy the site (below); and a Claude routine, started when the release closes its issue, does what `CLAUDE.md` requires: it comments "Copies updated" on that issue, and sends the author a notification naming each changed skill for him to save by hand, since no automated session can propose a skill card. It reports anything it could not do. (Started by the release, not on a schedule: the author's decision, Nov 30, 2026.)
6. **If anything fails,** `main` and the site go back to the last good release if they had moved, and the release files one issue in this repo, labelled `release-failed`, saying what failed and what to do (the author's decision, Dec 12, 2026, which retired the task queue; before it, the issue was filed there). It is fixed by a pull request into `next`, or in a setting by the author. No release starts while that issue is open; once it is closed, the next run tries again.

**Deploying the site.** The site bundles the skill's files when it is built, so it is deployed with each release, and trainees on the site and in Claude hear the same version.

- **When.** Right after `main` moves, from `main`'s commit, and only if the site's checks (C) passed on it. A release that changes nothing the site bundles (`site/`, `SKILL.md`, `sops/`, `fixed/`, and the rules pin in `measure/pins.json`) does not deploy it. The site also bundles the thought-and-word rules index, fetched from faadiallop/foundations when it is built, at the commit `measure/pins.json` names, so a change to the rules reaches the site when a pull request moves the pin and a release deploys it.
- **How.** `wrangler deploy`, run by the release workflow with a Cloudflare API token that can deploy this one Worker and nothing more. The token lives in a protected GitHub environment named `release`, open to `main` only, so no pull request's code can reach it. The site's own secrets (its Anthropic key, the owner token) stay in Cloudflare, as now, and never enter GitHub.
- **The database is never changed automatically.** If `schema.sql` changed since the last release, the release moves `main` but does not deploy, and files the step for the author as an issue here, labelled `release-failed`: apply the change himself (the command is in `site/README.md`), deploy, and close the issue. A database change is hard to undo, so it waits for his hand, and no release starts until he has done it, since its deploy would run against the old database.
- **A quick check after deploying.** The release asks the live site for its page and for a sign-in it should refuse, a few times over two minutes. If the answers are still wrong, it rolls the Worker back to its previous version (`wrangler rollback`), moves `main` back, and files the failure here. It then asks the site whether its coach can answer (`release.py coach`), and the site makes one small real call on its own key, about two cents: the rounds run on the author's Claude plan, so until then nothing has tried that key or the request the site sends (Dec 23, 2026: a release passed every check, and the coach on the live site could not answer). If Anthropic refuses what the site sent, the release is undone the same way. If the account has no credit, has reached its spending limit or has a key that is refused, the release stands, since the version before would fail too, and the run's summary and the release's record say what to do. The same answer holds how long trainees waited for the coach's first sound on the version before, and that line goes on with it, so that anyone who releases can see whether the wait became shorter or longer; times that are missing or wrong change nothing (blueprint #553, D5). A deploy by hand asks the same.
- **By hand, still.** The author can deploy as he does now. The release then deploys again from `main` at the next release, so the site does not stay on a copy that has not passed the checks.

Only the release App and the author can move `main`: a branch rule in GitHub forbids every other update to it. Both may pass every rule on it, so a red check there warns and does not lock. One check holds a pull request into `main`: "Teaching for main" is red while it brings teaching that the author has not been shown before a release (his decision, Dec 23, 2026; `measure/standing.py`), so that teaching comes through `next`. A fix to the site or the machinery passes it. A push straight to `main` meets no check before it lands.

## 8. Where the files live

`measure/` is the one home for checking; an existing test or check changes only as section 5 says, and new tests come in with a pull request. The conversation tests are in `measure/evals/`, so they no longer travel with every install of the skill, and "never change the skill and the measure in one commit" is a check on two paths. The fixed pieces' check is part of `measure/checks.py`. The report script, the test program and the coverage map will go in `measure/` too. The site's own tests stay in `site/test/`, where `npm test` expects them. CI lives in `.github/`.

## 9. What the author does himself

- In GitHub's settings: protect `main` and `next` (section 7); create the agents' App and, at step 4, the release App (section 2); and set up the protected environments that hold their keys and CI's other secrets (section 3).
- Set a spending limit on the Anthropic workspace the tests use. The tests draw on the API credits that come with his Max plan, through a workspace of their own, kept apart from the site's.
- At step 4: make a Cloudflare API token that can deploy only this Worker, and put it in the `release` environment.
- Close a release's failure (an issue here labelled `release-failed`) once it is fixed, unless the session that mends it and releases again does (`CLAUDE.md`, "When the author says to release now", step 4), and the issue for a database change once he has applied it (section 7).
- Say yes to each blueprint, which settles the amount its paid tests may use and the doctrine it names before a build starts; settle what a doctrine check leaves unsure; read what changed in the teaching, and then start each release (after one that did not go out, a session may start it again without waiting for him, only as steps 1 and 4 of the same section of `CLAUDE.md` allow); and read the weekly digest.
- Save the skills each release's notification names.
- Move the Cloudflare account to the Workers Paid plan before a release carries streamed hearing (`HEARING = "flux"`, chosen Dec 1, 2026) to the live site. *Done: the account was on Workers Paid when checked on Dec 19, 2026.* On the free plan it uses up the account's daily Workers AI allowance in about 14 minutes of listening, and then all hearing fails until 00:00 UTC (`site/README.md`). The author will most likely do this (Dec 1, 2026), and the site has no daily cap for streamed hearing, by his decision. This may change if he decides to bring all his models under one provider: he may instead open an account on a site that hosts models and have it handle the streamed audio.
- Create the routine that brings the copies up to `main` (section 7, item 5), on claude.ai: repository faadiallop/Apologetics-Bootcamp; started by GitHub's "issue closed" event on that repository, with no schedule; its prompt: "When the closed issue is labelled `release` and has no comment beginning 'Copies updated', do what `CLAUDE.md` says under 'After a release moves `main`', for that issue. Otherwise end at once, sending no notification."

## 10. Build order

1. **Protection, without self-merging.** Move the tests to `measure/evals/`; fold in the fixed check; extend the King James check to the fixed pieces and the site's prompts; change rule 7 and the rule on added tests in the measure's README; CI running the script and site checks on every PR; the file listing paths for his review, since removed. *Done Nov 27, 2026, except what needs the author's hand in GitHub's settings (section 9).*
2. **`next` and sorting.** *Started Nov 27, 2026: `SKILL.md` no longer has the coach commit new objections; the report script (`measure/gate.py`) runs in CI and only reports; the workflow that opens agents' pull requests through the App (`.github/workflows/agent-pr.yml`); `next` created. Still to come: the privacy check's name hashes. The weekly run is to be redone from the start (the author's decision), so it is not pointed at `agent/` branches. Until the release (step 4) exists, the author's own changes still merge into `main`, and `next` is brought up to `main` after each.* Create `next`; point the agents' PRs at it; the report script and the new B checks. Change `SKILL.md` so the coach puts a new objection on the trainee's card or in an issue, and no longer commits it to the Response Bank itself (now line 277), since that bypasses every check here.
3. **The measure in CI.** The test program, the coverage map, the PR screen and stored results, with spending limits. *Dec 14, 2026: the screen on each pull request was dropped (section 4, idea #243).* *Started Nov 27, 2026: `measure/run_tests.py` (the test program, through the Batch API with caching, refusing any batch that could cost more than its cap), `measure/coverage.py` (the coverage map, now also used by the report, which lists the tests that reach a change), and the `measure` workflow (the screen on each pull request, and a full run by hand). Until the Max plan's API credits can be claimed, the tests run on the author's subscription through Claude Code's own runner (`--engine claude-code`), with the token `CLAUDE_CODE_OAUTH_TOKEN` in the `measure` environment; a pull request's screen then uses the base branch's tests and settings, so that nothing a pull request wrote runs beside the token. One test was run this way on Nov 27 and passed.*
4. **Release.** The release run, the summary and hold window, moving `main`, the site deploy, and the move back on failure. Change `CLAUDE.md` so the copies are updated after a release, not after each push. *Built Nov 28, 2026: `.github/workflows/release.yml`, with its decisions in `measure/release.py`; the summary is an issue labelled `release`, assigned to the author, and he holds it by commenting "hold". `CLAUDE.md` now has the copies follow `main` after each release. It cannot move `main` until the author has done his part of section 9 (the release App, the `release` environment with the Cloudflare token, `measure` allowed for `main`), and the schedule runs from `main`'s copy of the workflow, so the first release is the author's own merge of `next` into `main`. Still to come: the live rounds at release.* *Nov 30, 2026: the copies are brought up by a Claude routine that the release's closing of its issue starts (section 7, item 5); the author creates it (section 9).* *Changed Nov 29, 2026 (the author's decision): no hold window, and no "go" or "hold". A script decides, after running again what fell back; the same run moves `main`; the issue labelled `release` is a record opened and closed at once, assigned to no one; and failures are filed in the task queue (section 7).*
5. **Merging itself.** Mason, and any agent outside it, merges its own pull request into `next` once its review has nothing left to mend and every check is green (section 2).
6. **Adding tests and checks** (section 5).
7. **The log reader and fixer** (section 6): the reader's limited token and the `findings` table on the site, the private check against stored conversations, and the refresh of the name hashes; at first proposing PRs only, with no self-merging, until its findings are seen to match the author's judgment.

## 11. Next: an Android or iOS app

The author wants to turn the boot camp into an app for Android or iOS (Nov 30, 2026). Today it runs as a skill in Claude and as the site, which trainees open in a browser.

How the app is built, what it costs and when its work starts are not yet decided, and this plan does not decide them. One thing already follows from the plan as it stands: **its checks come before its other work,** as the site's do (section 3, C), so that no change to the app merges untested.

## What the review changed

An independent review on Nov 27, 2026 found these, and the plan above now meets them:

- Saved copies follow `main`'s `SKILL.md` when its stamp changes, so a `live` tag would not have kept unreleased changes from trainees. Changes now merge into `next`, and `main` is the release.
- A PR could change the CI to read its secrets or pass itself. The checks now run from `next`'s copy, with secrets kept apart.
- Batch spending can't be stopped partway, so the limit is now checked before a batch is sent.
- Two tests, `steamroller-steps-in-order` and `teaches-a-new-tactic-first`, were missing from the README's tables. They are now listed.

The review also suggested holding any release that changes `SKILL.md` until the author has opened its summary. The author declined on Nov 27, 2026: a release that changes `SKILL.md` goes out as any other does.
