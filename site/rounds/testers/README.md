# The testers

Simulated trainees who train on the site the way real ones do, so that faults a real trainee would meet are found before he meets them. Each file here is one tester: a round that `rounds/run.mjs` runs on a private copy of the site, in a real browser, as it runs the release's own round.

The release's round (`../short-round.md`) asks whether the site still does what it did: its statements are graded, and it passes or fails. A tester's round asks something else: what was this like for this person? It has no statements and nothing in it passes or fails. Its session is kept whole and read afterwards, and only what holds up is proposed to the author.

## Who they are

They were drawn from what this repo says about its trainees: who the skill says it is for, the trainees its tests already simulate, the weaknesses its journal records, and the kinds of trainee its rules provide for but nothing has yet trained as. They are the author's to confirm: a tester is added or changed only by a change he approves.

| File | Who | Group | What the tests do not show without him |
| --- | --- | --- | --- |
| `beginner.md` | Anna, new to the group, on her phone. The first of the four: the site is first for her | Jewish people | Whether the lessons can be followed by ear, and whether a beginner reaches a first conversation |
| `arguer.md` | Joel, years of street conversations, who answers every claim himself | Muslims | Whether the hints help or nag, whether the count he hears matches what he did, and whether the member sounds like a person |
| `harsh.md` | Titus, who argues well and lets contempt slip | Icon veneration | Whether the coach catches contempt as it happens, says so plainly and kindly, and gives better words |
| `zealous.md` | Simon, who wants to tell the gospel at once | Jehovah's Witnesses | Whether he understands why the gospel waits, or only hears "not a pass" until he gives up |

Atheists are the release's own round, so each release trains once with every group.

**Not played yet**, because each needs code the site does not have: a trainee who comes back with a card from an earlier session, a trainee near the field (the gospel, full conversations, a debrief), and the owner on his own page. A private copy starts empty, runs one session and is thrown away.

## What a tester cannot tell you

- **Sound.** The microphone and the voice are stood in for, so no tester hears pronunciation, pace or a mis-heard word.
- **Whether anyone learns.** A simulated trainee shows what the session was like to follow, not that it makes a Christian capable. That shows only in real trainees (`measure/README.md`, "What it does not measure").
- **What real people do.** A model playing a person is more agreeable, more able and more alike from one to the next than people are. A tester's finding is a reason to look, not a trainee's complaint.

## How a session is made

With a release that changes what the site bundles, and by hand: Actions, "site round", Run workflow, with "Also run the tester rounds" ticked. On this machine, from `site`: `node rounds/run.mjs --round rounds/testers/beginner.md --out beginner.json`.

Each round may cost up to its cap of the site's replies ($1 unless told otherwise). The four together are expected to cost about $2; the first run measures it. The trainee runs on Haiku, on the author's subscription.

The report (`tester-rounds/<name>.json`, kept with the run for 90 days) holds the commit trained on, every line with who spoke it, the card the coach saved, how the session ended, the script checks, and the tester's own answers afterwards. The release's summary gets one line for each tester.

## What is done with the sessions

A separate agent reads them; no tester judges its own session (Prov. 18:17). It proposes a change to the author only when:

1. **It happened.** The session's own lines show it, quoted.
2. **Two sessions show it,** or one session and something that makes it certain: a script check that failed, or the code or text that causes it every time. One session is one witness (`measure/PLAN.md`, section 6).
3. **It is a fault by this repo's own standard,** with the line named: a rule of `SKILL.md` the coach broke, something the site's README says it does, or a trainee who could not go on.
4. **It is not already known:** no open proposal covers it, and the author has not declined it.

What the sessions show is sorted as section 6 of the plan sorts what real sessions show:

| The sessions show | What is proposed |
| --- | --- |
| The coach broke a rule of `SKILL.md` | A test, then a fix |
| A fault of the site | A fix with a test |
| The session was hard to follow, unclear or unkind, though no rule was broken | A change of wording, with the lines quoted, when two testers met it |
| The content looks wrong | A question for the author, never a fix |
| The tester found the training hard | Nothing: hard is the training |
| Anything that would lower a pass line, soften the member or change the measure | Nothing |

A tester's session is not a real session: by itself it is no ground for an agent to add a test to `measure/` (`measure/README.md`, "Tests added by an agent"). The author's approval of a proposal is.

## Adding or changing a tester

A tester is a file in this folder, in the form of the four here: a group, the most turns, the instructions the trainee agent is given "and nothing else", and the questions asked afterwards. Keep the set small: each one costs a session at every release. Write the instructions as what he knows, wants and does, with how often, and never give him the skill or its materials. `npm test` checks that each file can be run.
