# The testers

Simulated trainees who train on the site the way real ones do, so that faults a real trainee would meet are found before he meets them. Each file here is one tester: a round that `rounds/run.mjs` runs on a private copy of the site, in a real browser, as it runs the release's own round.

The release's round (`../short-round.md`) asks whether the site still does what it did: its statements are graded, and it passes or fails. A tester's round asks something else: what was this like for this person? It has no statements and nothing in it passes or fails. Its session is kept whole and read afterwards, and only what holds up is proposed to the author.

## Who they are

They were drawn from what this repo says about its trainees: who the skill says it is for, the trainees its tests already simulate, the weaknesses its journal records, and the kinds of trainee its rules provide for but nothing has yet trained as. They are the author's to confirm: a tester is added or changed only by a change he approves.

| File | Who | Group | What his session shows that no test run so far has |
| --- | --- | --- | --- |
| `beginner.md` | Anna, new to the group, on her phone. The first of the four: the site is first for her | Jewish people | Over a whole sitting of lessons: whether the coach asks only what it has taught, teaches again after a miss, explains its terms, and copes with a mis-heard verse |
| `arguer.md` | Joel, years of street conversations, who answers every claim himself | Muslims | What the measure's live rounds would show, had they been run, and on the site: whether the hints help or nag, whether the count he hears matches what he did, and whether the member talks like a person |
| `harsh.md` | Titus, who argues well and lets contempt slip | Icon veneration | Whether the coach catches contempt as it happens, says so plainly and kindly, and gives better words |
| `zealous.md` | Simon, who wants to tell the gospel at once | Jehovah's Witnesses | Whether he understands why the gospel waits, or only hears "not a pass" until he gives up |

Atheists are the release's own round. Nobody here trains for the Latter-day Saints or the Hebrew Israelites yet; a release reaches those two only by a practice round.

**Not played yet**, because each needs code the site does not have: a trainee near the field (the gospel, full conversations, a debrief), and the owner on his own page. A private copy starts empty, runs one session and is thrown away. A trainee who comes back with a card can now be played: a round file's "His card" section is put in the copy's database before he signs in, as `../practice-round.md` does.

## What a tester cannot tell you

- **Sound.** The microphone and the voice are stood in for, so no tester hears pronunciation, pace or a mis-heard word.
- **What a listener forgets.** At every turn the trainee agent is given all that has been said so far, as text. It cannot lose the thread as someone listening does.
- **Whether anyone learns.** A simulated trainee shows what the session was like to follow, not that it makes a Christian capable. That shows only in real trainees (`measure/README.md`, "What it does not measure").
- **What real people do.** A model playing a person is more agreeable, more able and more alike from one to the next than people are. A tester's finding is a reason to look, not a trainee's complaint.

## How a session is made

With a release that changes what the site bundles, and by hand: Actions, "site round", Run workflow, with "all", or the names of the testers to run (such as `zealous,arguer`), in the "testers" box. On this machine, from `site`, with `claude` signed in: `node rounds/run.mjs --round rounds/testers/beginner.md --out beginner.json`.

Each round may cost up to its cap of the site's replies ($1 unless told otherwise). The four together are expected to cost $2 to $3; the first run measures it. The trainee runs on Sonnet, on the author's subscription, since a tester is worth its session only while it keeps to the person it plays. The turns each tester is given are first judgments: the first sessions show whether they reach far enough.

The reports are kept with the run for 90 days, as its artifact `tester-rounds`: one `<name>.json` for each tester, holding the commit trained on, every line with who spoke it, the card the coach saved, how the session ended, the script checks, and the tester's own answers afterwards. `gh api "repos/<this repo>/actions/artifacts?name=tester-rounds"` lists them, the newest first, and `gh api repos/<this repo>/actions/artifacts/<id>/zip` fetches one. A set of sessions is known by that artifact's id and by the commit its reports name. The release's summary gets one line for each tester.

## What is done with the sessions

A separate agent reads them, the testers' judge; no tester judges its own session (Prov. 18:17). It runs at the end of each release that moved `main`, and by hand: Actions, "judge", Run workflow (`.github/workflows/judge.yml`). It reads every set made since the release before, and the sheet it is given is `measure/judge.md`. It proposes a change to the author only when:

1. **It happened.** The session's own lines show it, quoted.
2. **Two sessions show it,** or one session and something that makes it certain: the code or text of the site that causes it every time, or a script check that failed for a cause in the site itself, not in the round runner, its cap, or a service the site calls. One session is one witness (`measure/PLAN.md`, section 6), and a tester's own account of its session adds none.
3. **It is a fault by this repo's own standard,** with the line named: a rule of `SKILL.md` the coach broke, something the site's README says it does, or a trainee who could not go on.
4. **It is not already known:** no open proposal covers it, and the author has not declined it.

What the sessions show is sorted as section 6 of the plan sorts what real sessions show:

| The sessions show | What is proposed |
| --- | --- |
| The coach broke a rule of `SKILL.md` | A test, then a fix |
| A fault of the site | A fix with a test |
| The content looks wrong | A question for the author, never a fix |
| The tester found the training hard | Nothing: hard is the training |
| Anything that would lower a pass line, soften the member or change the measure | Nothing |

Each proposal is an issue of this repo labelled `by-tester`, with the lines of the session it rests on and the set it was seen in. A script files it, not the judge, which can reach nothing but its own folder (`measure/judge.py`). Nothing is done on a proposal until the author says so. To decline one, close it as not planned, with a comment saying why: the judge is shown that comment and does not propose it again. To answer a question, close it with a comment. A run of the judge that fails files an issue saying so.

A tester's session is not a real session: by itself it is no ground for an agent to add a test to `measure/` (`measure/README.md`, "Tests added by an agent"). The author's approval of a proposal is.

## Adding or changing a tester

A tester is a file in this folder, in the form of the four here: a group, the most turns, the instructions the trainee agent is given "and nothing else", and the questions asked afterwards. Keep the set small: each one costs a session at every release. Write the instructions as what he knows, wants and does, with how often, and never give him the skill or its materials. `npm test` checks that each file can be run.
