# Plan: from one skill to a training tool for every Christian

**Status: a draft, written Nov 28, 2026, and revised the same day with the author's first answers. He is to review the whole plan before any work on it begins. Nothing in it is built, and no agent or session starts on it until he says it is approved.** Section 13 lists his decisions and those still open.

**Only the author changes this plan,** himself or through Claude sessions he directs, which act as his GitHub account. Section 8, "The plans are locked", says how GitHub enforces it.

## 1. The goal, and what governs it

**The goal.** Any Christian, in his own language, on the phone he already has or in his car, can train by voice to answer any false religion or cult on any question it raises, until he can do it himself and train another. Agents improve the tool every day; checks keep it from drifting or breaking; those who oppose it cannot corrupt it, drain it or expose its trainees; and it costs little enough to give away.

**What governs it.** Christ sent his people to "teach all nations" (Matt. 28:19; Acts 1:8), and what is learned is to be committed "to faithful men, who shall be able to teach others also" (2 Tim. 2:2; Titus 2:3–4). Four things follow for this plan, each from the author's own request:

| He asked for | Scripture | What the plan does |
| --- | --- | --- |
| Every language | "how hear we every man in our own tongue, wherein we were born?" (Acts 2:8; Rev. 7:9) | Section 5 |
| Checking without drift | "Prove all things; hold fast that which is good" (1 Thess. 5:21; Acts 17:11) | Section 7 |
| Security against opponents | "be ye therefore wise as serpents, and harmless as doves" (Matt. 10:16; Neh. 4:17) | Section 9 |
| Low cost | "freely ye have received, freely give" (Matt. 10:8; Luke 14:28) | Section 10 |

**What no part of this plan may do.** No check, agent, translator or reviewer here decides what is true. Scripture judges the teaching (Isa. 8:20), and the author answers for it (Jas. 3:1), as `measure/PLAN.md` already says. Every part below is built so that more work can be done without that judgment passing to a machine.

## 2. What stands today, and what is missing

**What stands** (read from the repo on Nov 28, 2026):

- **The skill**: `SKILL.md`, five groups with one argument each (Muslims, Jehovah's Witnesses, Jewish people, atheists, icon veneration), each with an SOP, a response bank, a training plan and draft fixed pieces. English only.
- **The measure**: script checks, 17 conversation tests, three live rounds, and an approved plan for sorting, checking and releasing every change (`measure/PLAN.md`). Its build steps 1 to 4 are built or started; steps 5 to 7 (merging itself, added tests, the log reader) are not.
- **The site**: a Cloudflare Worker that runs the coach by voice for the owner and those he invites, with spending limits sized for $20 a month and five testers. No trainee has used it yet (`loop/journal.md`, Nov 27).

**What is missing, set against the goal:**

| The goal needs | Today |
| --- | --- |
| Any topic for a group | One argument for each group; the file layout allows no second one |
| Any language | English only, in the text, the speech and the King James check |
| Phone apps, and the car | A web page; no installable app |
| Agents improving it daily | The checking is half built; the weekly run is to be redone; no agent runs on a schedule |
| Safety against opponents | Good for five invited testers; not designed for strangers or for hostile countries |
| A cost that scales | About $3.50 a trainee a month at the cap, paid from one pocket |

## 3. Six decisions that shape everything else

Each is a recommendation with its grounds. The author's answers are asked for in section 13.

**1. One engine, thin apps.** The Worker keeps all the logic: who speaks, the prompts, the limits, the content. The web page, the iPhone app, the Android app and the car screens only listen, send text, receive text and speak. Grounds: every surface then runs the engine the measure has already tested, so one check covers four surfaces; and a fault is fixed by rolling the server back in minutes, where an app already installed on a phone cannot be recalled.

**2. One source, generated copies.** Each piece of teaching is written once, in English, in the repo. Everything else is made from it by a script and carries its stamp: the site's bundle, the apps' content, each translation, the reading copy. Grounds: `CLAUDE.md` already records that hand-kept copies "fall behind"; and a script can tell a stale copy from a current one by its stamp at no cost, as `VERSION` does today.

**3. Scripts place Scripture; models never write it.** Wherever the trainee hears Scripture, in any language, the words come from a stored Bible text by reference. Grounds: the King James check already catches a misquoted verse only after it is written, and this prevents it; and in a language the author cannot read, it is the one way he can know that the verse was not altered.

**4. The author's attention is the scarce thing, so the plan spends it only where no check can stand in.** Agents may produce far more than one man can read. So the plan caps how much waits for him, gives him one summary a week, and lets him appoint reviewers under him (section 8). Grounds: Moses could not judge every matter alone and set able men over the smaller ones (Exod. 18:17–22; Acts 6:2–4); and the measure plan already rests on this split, where scripts and tests clear Tier 1 and doctrine waits for him.

**5. Build in stages, and open each to no more people than its checks can bear.** Grounds: "which of you, intending to build a tower, sitteth not down first, and counteth the cost, whether he have sufficient to finish it?" (Luke 14:28; Prov. 24:27); and the site's own limits were sized this way, for five testers before more.

**6. His Claude usage is a budget, and his own use comes first.** The agents and the tests draw on the author's own Max plan, the same limits he uses to work with Claude and to train. So a reserve is kept for his own use, including tasks of his own, and this project gets a share of the rest, as each of his projects will. Its use is measured, spent in order of importance, and stopped at once when a limit is reached. The division between projects belongs in the foundations repo, since it governs all of them (section 10, "His Claude usage"). Grounds: his rules count usage as a cost to be counted and kept to the cheapest design that meets the quality bar, without needless fan-out of agents (design-principles rule, "Lowest cost that still meets the quality bar"); and Anthropic's terms say a plan's limits "assume ordinary, individual usage," so a steady automated load belongs on an API key in time.

## 4. Content: any group, any topic

**The change.** Today a group has one argument. The goal needs many: for Muslims, the Islamic Dilemma (written), then child marriage, the crucifixion, the deity of Christ; for Jehovah's Witnesses, the Bread of Life (written), then the deity of Christ, the name Jehovah, 1914; and so on for each group.

**The layout.** A group keeps what is common to it once (the foundation, the background, its beliefs and terms, its personas). Each topic under it is one argument in the standard template, with its own response bank, training plan, fixed pieces and tests:

```
skills/apologetics-boot-camp/content/
  manifest.json                  made by a script: every group, topic and language, with status and stamp
  en/
    shared/                      overview, methodology, the shared rubric and personas
    islam/
      group.md                   A and B of today's SOP: said once for the group
      islamic-dilemma/           sop.md  bank.md  plan.md  fixed.md
      child-marriage/            the same four files
```

It stays inside the skill's folder so that an install of the plugin still carries it. The coach loads the group file and one topic, never the whole group, which also keeps each call small (section 10).

**Each group has a main topic.** A trainee who names only a group ("train me for Muslims") goes straight to its main topic, with no question asked: today's argument for each group, such as the Islamic Dilemma for Islam and the Bread of Life for Jehovah's Witnesses (the author's decision, Nov 28, 2026). The manifest names each group's main topic, and a script fails if a group has none or the one named is not approved. Once he has begun, the coach tells him in a sentence that other topics exist, and he can name one at any time.

**Moving without breaking.** Saved copies on phones fetch today's paths from `main`. So the new layout is added beside the old; the skill is changed to read the manifest; and the old paths are removed only at a later release, once the stamps show the saved copies have moved over. No release ever leaves a coach pointing at a missing file; `named-files` already checks this.

**A topic's life.** `proposed → sourced → drafted → approved → tested → released`, and then the same for each language. Only an approved topic is used with trainees, as only an approved fixed file is today.

**The rule for sources.** Every claim about what another religion teaches rests on that religion's own texts, quoted with edition and reference, stated as its members would state it, with two witnesses. The template already requires this (`00-overview-and-template.md`, parts B and C). Three grounds for holding to it without exception as topics multiply: it is true dealing (Exod. 20:16; Prov. 18:13); it is the argument's strength, since the method works inside the other side's own authority; and it is the defence if a store or a court is told the app slanders a religion (section 9). Hard topics such as child marriage are put as questions about the person's own sources, "with meekness and fear" (1 Pet. 3:15; 2 Tim. 2:24–25), and the rubric already fails a round on mockery.

**Checks that grow with the topics:**

- **Quotations match their source, for every registered text.** The King James check becomes one check that takes a list of texts: the King James Bible, each language's Bible, and each other text that can lawfully be stored (a public-domain Qur'an translation, for one). A quotation from an unregistered source is listed for a person to look at.
- **Citations exist.** An agent that did not write the topic opens each cited source and confirms the quotation is there, in context. It can only raise a flag.
- **Template and witness counts.** A script confirms that every part of the template is present and every premise and reply names at least two sources.
- **A standard set of tests for each topic,** written from the topic by a hand that did not draft it: the coach states the argument as the SOP does; the member says only what the bank records; the coach catches a planted error of fact by the trainee; the gospel is not altered. The 17 tests of the coach's conduct stay as they are and run across a rotating sample of topics.

**Which topic is next.** A queue the author orders. It is fed by what trainees ask for (a count, kept without their words), by what members actually say in debriefed field conversations, and by the harvest of public sources.

## 5. Every language

A language is ready only when eight things are ready. Translation of the text is one of them.

| # | What must be ready | How |
| --- | --- | --- |
| 1 | A Bible in that language | The author, with the language's reviewers, chooses one translation whose text may lawfully be stored (public domain or licensed). Scripts place every verse from it (decision 3). For English this stays the King James Version |
| 2 | The other group's texts in that language | The editions its members actually read there, registered for the quotation check where lawful |
| 3 | A list of fixed terms | The names of the tactics, "supporting verses", and the words doctrine turns on (person, nature, begotten). The reviewers approve the list once; a script enforces it |
| 4 | The teaching, translated | See the pipeline below |
| 5 | What members say there | A Muslim in Jakarta does not argue as one in London does. The response bank is harvested afresh from sources in that language; a translated bank is only a start |
| 6 | Speech on the phone | The phone's own speech recognition and voice must handle the language well, since they are free (section 10). Where they do not, the language waits, or the author accepts a cost for each minute |
| 7 | The coach in that language | The measure is run in the language, and must pass at the English pass lines before trainees meet it |
| 8 | Two reviewers | Native speakers, sound in doctrine, whom the author appoints. Nothing in their language is approved without both (Deut. 19:15; 2 Cor. 13:1) |

**The pipeline for item 4.** The approved English is the source, cut into numbered units.

1. A translator agent translates a unit, leaving every verse as a reference for the script to fill.
2. A second agent, which never sees the English, translates it back.
3. A third compares the two English texts and flags any change of meaning.
4. Scripts fill the verses, enforce the term list, and check the layout and word limits.
5. The two reviewers read it and approve it, or correct it.

**Keeping translations from drifting.** Each translated unit carries the stamp of the English it was made from. When the English changes, a script marks the unit stale, with no model call. An English change marked as a **correction** (the old text was wrong) withdraws the stale translation at once, and the coach falls back to saying that the piece is being revised; an **improvement** leaves the old translation in use until the new one is approved. The author marks which it is.

**What stays in English.** The coach's instructions (`SKILL.md`) stay in English, so there is one engine to test. Everything the trainee hears as teaching comes from the approved translation. The coach's own remarks (a hint, a score, a correction) are composed in the language as he speaks; item 7 and the term list are what check them, and this is the weakest link in a language the author cannot read.

**Order of languages: by how many people in the United States speak them at home** (the author's decision, Nov 28, 2026). By the Census Bureau's survey for 2018–2022, the three most spoken after English are **Spanish** (61 percent of those who speak another language at home), **Chinese** (5 percent, all forms counted together) and **Tagalog** (2.5 percent). After them, by the same survey as others report it, come Vietnamese, Arabic, French and Korean; that order is to be confirmed from the Census Bureau's own table before work on them begins. So the first language is **Spanish**, a pilot that will show the real cost in the author's time.

A language that is next in the ranking but not ready, most often for want of two reviewers, waits; work moves to the next language and returns when it is ready. Reviewers take longest to find, so the search for Spanish reviewers starts first (section 11).

**A Bible for each.** Item 1 asks for a translation whose text may lawfully be stored. I suggest, for each, an older Protestant translation that is widely used and, I believe, in the public domain, as the King James Version is in the United States:

| Language | Suggested Bible |
| --- | --- |
| Spanish | Reina-Valera 1909 |
| Chinese | Chinese Union Version (1919), in both traditional and simplified characters |
| Tagalog | Ang Dating Biblia (1905) |
| Vietnamese | the 1926 translation (Bản Truyền Thống) |
| Arabic | Smith–Van Dyck (1865) |
| French | Louis Segond (1910) |
| Korean | To be found: the most used Korean translations are still under copyright, as far as I know |

These are from memory. Each choice, and its public-domain status, is for the author to approve with that language's reviewers. The phones' speech is good in Spanish, Chinese and Vietnamese; for Tagalog it must be tested (item 6).

## 6. The apps: web, phone and car

**The path, cheapest first:**

1. **The web page, made installable** (a "progressive web app"): an icon on the home screen of any phone, with no store and no fee. This reaches both kinds of phone, in every country, while the native apps are built, and it remains the one channel no store can take away (section 9).
2. **An iPhone app and an Android app,** each thin (decision 1): sign in, choose a group and topic, one screen for talking, and the trainee's progress. Each uses the phone's own speech recognition and voice.
3. **The car.**

**Why two small native apps, not one shared codebase.** The car screens must be written with each platform's own tools in any case; so must the speech; and beyond those the apps hold only a few screens. A shared layer would add a large dependency to save little. The cost is two codebases that can drift apart, which section 7 guards against with one written contract and one scripted session that both must pass. The alternative, if the author prefers it, is a shared codebase (React Native or Flutter) with native car and speech parts; it would reach the stores a little sooner and carry more to keep up to date.

**The car.**

- **iPhone (CarPlay).** Since iOS 26.4 (March 2026) Apple allows voice-based conversational apps in CarPlay. The reported rules fit a voice-only coach closely: the app must be granted an entitlement by Apple, start by voice, use no wake word, show at most three screens built on Apple's voice template, and show no text of the replies. Apple approves each request, so the request goes in early (section 11). These rules are from press reports; Apple's own CarPlay guide is to be read before building.
- **Android (Android Auto).** I found no category for third-party conversational apps; the published categories are navigation, media, calling and messaging, points of interest, smart-home devices and weather. Until Google opens one, Android in the car works two ways: the phone app over the car's Bluetooth, which works in any car; and the fixed lessons offered as audio through Android Auto's media screens. This is to be checked again when the car stage begins.
- **Safety.** A practice round asks more of the mind than a podcast does. Section 13 asks the author whether the car offers full rounds, or only lessons, review and recall drills.

**What a trainee can do with no network and no cost:** hear the approved fixed lessons, stored on the phone, and drill the key passages, with the phone comparing what he said to the stored verse. Practice rounds need the network.

**Design rules for every surface** (from the platform makers' guidelines): each platform's own conventions; text that scales with the phone's setting; right-to-left layout for Arabic, Urdu and Persian; sound and a visible state for every action, since nothing is read; and nothing that needs the eyes in the car.

## 7. Verification: no drift, no regression

`measure/PLAN.md` stays the base: tiers, scripts first, the measure on each change and in full at each release, the hold window, and the rule that nothing already in the measure is softened without the author. This section adds what the larger tool needs.

**Drift: seven kinds, each with its guard.**

| What drifts | Guard |
| --- | --- |
| Copies from their source | Decision 2: copies are generated and stamped; a script fails any copy whose stamp is old. Fewer copies are kept by hand (section 13, open question 6) |
| A translation from its English | Stamps on each unit, and the correction rule (section 5) |
| The teaching, by many small changes | Lines of Scripture stay protected and doctrine stays Tier 2, as now. Added: a short **statement of what the boot camp affirms and denies**, written by the author, which a reviewing agent checks every content change against. It can only raise a flag |
| The coach, by changes that each passed alone | The full measure at each release, as now. Added: a **held-back set** of tests kept in a private repo, run only at release and never shown to the agents that write fixes. Agents can read every test in this public repo, and what is aimed at too directly stops measuring (the measure's own README says a measure that moves to suit the result measures nothing) |
| The model | Model names are pinned. A new model is adopted only as a change of its own, after the full measure and the live rounds pass on it, in every language in use. A retirement notice from Anthropic opens that work at once |
| The apps from the engine | One written contract for the engine's interface (`/v1`), checked on both sides. Recorded sessions from each released app version are replayed against every new engine, so an old app in someone's pocket keeps working. The engine can tell an app too old to be safe to update itself |
| What it depends on | Lockfiles, CI actions pinned to exact commits, weekly grouped updates as Tier 2 changes |

**Regression: checks in order of cost.**

1. Script checks: seconds, free, on every change.
2. Unit tests: the site's, and now each app's.
3. Contract tests between apps and engine.
4. Conversation tests: the screen on each change, the full measure at release (as now), with each topic's standard set and each language's run chosen by the coverage map.
5. One scripted voice session from start to finish in each app, on a simulated phone, with the speech fed in as text.
6. Hostile tests (section 9): attempts to pull the coach out of its work.
7. The live rounds, and at each app release a check on a real phone and a real car by a person, since no simulator proves a car.
8. After release: the quick check, the roll-back, and for the apps a staged rollout (a few percent of phones first).

**Measuring the mission, not only the machine.** Counts kept without anyone's words: how many trainees pass each stage, where they stop, how many debrief a real conversation, how many go on to train another, and the cost of each stage passed. These show whether the tool does what it is for. They never move a pass line; that stays in the measure.

**Every failure becomes a test,** as the measure plan already provides (its section 5).

## 8. The agents

**How they work.** Each agent is a job that GitHub Actions runs on a schedule or on an event. It runs Claude Code with one task, the least access that task needs, and a brief that names the author's rule skills. Each pushes to an `agent/...` branch; the agents' App opens the pull request into `next`; the tiers decide what merges. All of this is the measure plan's design, extended to more jobs.

**Agents never act as the author.** On GitHub an agent holds only the agents' App's narrow token, never the author's own account. This matters because the author's own Claude sessions act as his account. If an agent held that account too, GitHub could not tell its work from his, and nothing could lock what is his alone. Claude itself runs on his Max plan's token, as the tests already do (`CLAUDE_CODE_OAUTH_TOKEN`, in a protected environment). An agent that reads untrusted text (an issue, a log, a harvested page) runs with no shell and no web access, only reading and editing files in its checkout, so that a planted instruction can neither run a command nor send the token anywhere. One exception: the copies updater must propose skill cards, which only a Claude app session can do, so it stays a session the author has scheduled, and it writes nothing to the repo but its comment on the release issue.

| Agent | Job | Its changes |
| --- | --- | --- |
| Planner | Once a week, reads this plan's backlog, the journal and what is waiting, and hands out the next jobs. Agents do not choose their own goals | Records only |
| Log reader, test writer, fixer | As `measure/PLAN.md`, section 6 | As planned there |
| Harvester | Gathers what members actually say, from public sources, for each group, topic and language | Member's words with a public source: Tier 1 |
| Topic drafter | Takes the next topic in the queue, gathers its sources, drafts the SOP, bank, plan and fixed pieces by the author's rules | Tier 2: the author approves |
| Source checker | Confirms each citation in a draft, independently | Flags only |
| Translator, back-translator, comparer | Section 5 | To the language's reviewers |
| App builders | One feature at a time from the backlog, proved from start to finish before it is offered | Tier 1 or 2 by path |
| Keeper | Dependency updates, the price table, dead links, stale references, the secret scan | Tier 2 |
| Guard | Runs the hostile tests each week against the live coach; reviews changes that touch sign-in or money | Flags only |
| Steward | A weekly cost report, and proposals to lower the cost of a turn, each proved by the measure | Tier 1 or 2 by path |
| Releaser, and the copies updater | As planned | As planned |

**Tiers for the new paths.** Tier 2: every topic's teaching, every translation until its two reviewers approve it, the term lists, the statement of what is affirmed, the apps' sign-in, storage and network code, and anything a store or a user's safety depends on. Tier 1, once its tests exist: app screens and wording drawn from the approved strings, and the engine files already listed as Tier 1.

**Keeping the author from being buried.**

- **A cap on what waits for him.** When more than a set number of Tier 2 changes wait (five, to begin), the agents that make Tier 2 work stop, and the planner turns them to tests, checks and Tier 1 work.
- **One summary a week,** the release issue, as now.
- **Reviewers under him** (below).

**Reviewers: they ask by issue; they approve on the pull request.** The author asked whether reviewers could file issues for Claude to handle automatically. They can, with one change: an issue may only *ask* for a change. What lets a change through is an approval on its pull request, since GitHub cannot fake that sign, while the text of an issue can say anything.

1. **Appointing.** The author lists each reviewer, with his GitHub login and his scope (a language, or a group's topics), in `.github/reviewers.json`, and names him in `CODEOWNERS` for that folder only. Both files are the author's alone. GitHub counts a code owner's approval only if he has write access, so each reviewer gets it. A branch ruleset then lets him push to no branch at all, since agents make every change; he only comments and approves. This also keeps a reviewer from adding a commit to one of the author's own pull requests.
2. **Asking.** A reviewer files an issue on a form: which file and passage, what is wrong, the correction, and its source or verse. A workflow checks the issue's author against the list, not anything the issue says, and checks that the file is within his scope. Only then is the issue labelled for the agents.
3. **Handling.** Within the hour, an agent makes the one change asked for, on a branch, and opens a pull request that names the issue. A script, not the agent, refuses any change outside the reviewer's scope. The agent works with no shell and no web access (above), and review E reads the issue for planted instructions.
4. **Approving.** The pull request needs the approval of another reviewer of that scope, never the one who asked, for "in the mouth of two or three witnesses shall every word be established" (2 Cor. 13:1; Deut. 19:15). Doctrine common to every group, the measure and these plans need the author. Reviewers can also suggest wording on the pull request's lines, and the agent applies it to the same pull request.
5. **Everyone else.** The repo is public, so anyone can open an issue. A stranger's issue is never acted on automatically; the planner puts it in the author's weekly summary.

**Why this is safe enough:**

- **A stolen reviewer account,** the likeliest attack, can only propose changes within one scope, and another reviewer must approve each one. The release hold still follows, and the weekly summary lists every change a reviewer asked for.
- **Two-factor sign-in on every reviewer's account.** GitHub can require it only in an organization, so the repo moves into a free GitHub organization, to be owned by the nonprofit once it exists (section 9).
- **Limits.** Each reviewer has a cap on open requests (three, to begin). The author removes a reviewer by deleting one line.

**The plans are locked.** This plan and `measure/PLAN.md` are changed only by the author, himself or through Claude sessions he directs (his decision, Nov 28, 2026). Four things enforce it:

1. `CODEOWNERS` names him as the owner of both files.
2. A check named "Author-only files" fails any pull request that touches either file, unless the pull request was opened by his account from a branch not named `agent/...`. The agents cannot change the check: it lives in `.github/`, which the agents' App has no permission to change.
3. Agents never hold his account (above), so a pull request opened by his account is his, or his own Claude's.
4. **His part, in GitHub's settings:** on `next` and `main`, require pull requests, require review from code owners, and make "Author-only files" a required check. Then a pull request that removes the check is left waiting for it, and cannot merge. Until he sets these, items 1 and 2 only report.

**Trust is earned by record.** Each agent begins by proposing only. Its Tier 1 class starts to merge itself after a set run of its changes (ten, to begin) that the author did not reverse; one reversal resets the count. The measure plan already does this for new script checks.

**One switch stops them all.** A repo setting that every agent's workflow reads first. The author flips it from his phone.

**What the agents run on.** The author's Max plan at first, within the share and the order set in section 10, "His Claude usage". A run that finds no work makes no model call: the workflow looks for waiting issues or findings before it starts Claude, so an hourly check costs nothing on a quiet hour.

## 9. Security

**Who is against it, and what they would want.**

| Opponent | Aim |
| --- | --- |
| Those hostile to the work | Corrupt the teaching; make the coach say something shameful and publish it; get the app removed from the stores; expose the author |
| A hostile state or community where a trainee lives | Learn who is training |
| Anyone | Steal the keys; run up the bill; take the site down |

**What is protected, most important first:** the trainees' safety; the truth of what is taught; the money; the site's being up; the author's accounts and name.

**1. The trainees.** In some countries a brother found with this app could lose his liberty or his life. So:

- **Collect almost nothing.** No real name, no email required, no phone number, no contacts, no location. Sign-in is by invite code now, and by the phone's own passkey later.
- **Keep almost nothing.** The trainee's card lives on his phone where there is an app. Before his first session he is told, in his language, that sessions may be read to improve the training, and he chooses whether to share his. What was said is removed from the server at the end of the session unless he agreed (the author's decision, Nov 28, 2026). The log reader reads only shared sessions. Logs never hold what was said, as now. The sign-in record drops the country.
- **On the phone:** a lock on the app, an option for a plain name and icon, no notification that shows content, and one action that wipes it.
- **Say plainly what cannot be hidden.** His network can see which site his phone reaches, and what he says is sent to Anthropic to be answered. A notice in his language tells him so before he begins, so that he and his church can judge the risk; they know their country.

**2. The teaching.** The ways in are a pull request, an issue, harvested text, a training log, a translation, a misled agent, a dependency, and a stolen account. The measure plan answers the first four and the agent. Added here: two reviewers for every language, so one hostile or careless translator cannot change doctrine alone; scripts that place Scripture; signed commits on `main`; and the release App as the only hand that moves it.

**3. The live coach.** Someone will try to turn it into a free chatbot, or make it mock a religion and record that. So the coach's prompt confines it to the training and treats whatever a trainee says as speech to answer, never as orders; the hostile tests in section 7 run at every release; each person's allowance bounds what misuse can cost; and the apps show no text of the conversation, which leaves little to screenshot.

**4. The money and the site.** No call to a model is ever made for someone unknown. A person trains through an invite, from the author, a church, or someone already training, so every trainee traces back to someone. The phone proves it is a real copy of the app (Apple's and Google's free attestation checks), and the web page uses a free challenge against scripts. Allowances apply to each person, each phone, each chain of invites and the whole site, so one chain's abuse can be cut off without touching the rest. The hard limit at Anthropic stands behind all of it, as now.

**5. The accounts.** GitHub, Cloudflare, Anthropic, Apple, Google and the domain's registrar each get a hardware key or passkey, recovery codes kept offline, and a second trusted owner, so that the work does not hang on one man's phone or one man's life. Tokens stay narrow and short-lived, as the measure plan already has them. The repo moves into a free GitHub organization, so that two-factor sign-in can be required of everyone with access (section 8). **The stores show the legal name of whoever holds the developer account,** so if the author enrols in his own name, his name is on the app. This is one more reason for the nonprofit to hold the accounts before the apps go to the stores.

**6. What it is built from.** Few dependencies, pinned; GitHub's free secret scanning and push protection; a `SECURITY.md` that tells a finder how to report a weakness privately.

**7. The stores.** Apple's rule 1.1.1 names "mean-spirited" commentary about religion as grounds for refusal, and Google's forbids inciting hatred of a religion. The app's defence is what it is: it trains Christians to ask questions gently, from the other side's own sources (section 4). The listing says so. The risk remains that a campaign of reports gets it removed, so the web app stays whole and equal, and the Android app can also be downloaded straight from the site.

**8. The law.** Four matters need a lawyer's reading once, before strangers are admitted: privacy law where trainees live; how much of living authors' books and of copyrighted translations may be quoted; a minimum age; and who owns the accounts. I am not a lawyer. Section 13 recommends that a church or a nonprofit own them, which also shields the author's own name.

**9. When something goes wrong.** One page, rehearsed once: pause training (the switch exists), revoke the key, roll back, tell those affected.

**The repo stays public.** Opponents can read every prompt and plan in it. But the coach fetches the skill from it, CI is free because of it, and safety that depends on hiding the design is weak in any case. Keys, the held-back tests and the findings stay private.

## 10. Cost

**What it costs to keep the doors open.**

| Item | Cost | Note |
| --- | --- | --- |
| GitHub, with CI on Linux and Mac | Free | For a public repo; from memory, to confirm |
| Cloudflare | Free, then $5 a month | The free database allows 5 GB and 100,000 rows written a day; the paid plan's minimum is $5 |
| Apple's developer program | $99 a year | Waived for a nonprofit that is a legal entity and offers only free apps; not for an individual |
| Google Play | $25, once | From memory; to confirm |
| A domain | About $12 a year | |
| Speech, both ways | Free | The phone's own, on every surface |
| Agents and tests | Nothing added, at first | They run on the Max plan the author already has, within a set share of it (below) |

So the standing cost is under $20 a month. **The cost that grows is the model's answers.**

**What a trainee costs.** By list prices and file sizes, a full session of 40 turns costs about 15 to 45 cents, most of it the coach rereading the skill and the group's materials (about 50,000 tokens) on each turn. This is an estimate; the site already records the real cost of every call, and the first outside trainees will give the true figure. At today's cap of $3.50 a trainee a month:

| Trainees active in a month | At the cap | At a target of $1 each |
| --- | --- | --- |
| 100 | $350 | $100 |
| 1,000 | $3,500 | $1,000 |
| 10,000 | $35,000 | $10,000 |

One pocket cannot carry that. So two things are needed: a lower cost for each trainee, and an answer to who pays.

**Lowering it.** In order of gain for effort. Each is adopted only if the measure still passes, since cost is never cut below the quality bar.

1. **Measure first.** A weekly report from the site's own records: cost for each turn by role, how often the cache was hit, cost for each stage passed.
2. **Fixed pieces with no model call.** Already designed (`fixed/README.md`), waiting on the author's approval of the files. A beginner's first sessions are mostly fixed pieces, so they then cost close to nothing, and they work offline.
3. **Load less.** One topic and the part of the skill for the stage in hand, not the whole. Halving what the coach rereads nearly halves the cost of a turn.
4. **Share the cache.** What is common to all trainees of a topic is placed first, so one trainee's call warms the cache for the next. The busier the site, the cheaper each trainee. A one-hour cache is used where traffic is thin.
5. **The cheapest model that passes.** The member and the router already run on Haiku. Each narrower coaching job (a hint, a fixed check question) is tried on Haiku and moved only if the measure holds. Haiku as the whole coach scored 86 of 104, so not that, yet.
6. **Free practice.** Lessons and verse drills on the phone (section 6) give a trainee something to do every day that costs nothing.

**Who pays: donations** (the author's decision, Nov 28, 2026). Training is free to every trainee, and gifts pay for it.

- **One fund, an allowance for each trainee.** Gifts go into one fund that pays for every trainee's sessions, within each one's allowance. The site already tightens the daily budget when the month's money runs low; with donations it does so by what has been given. Training slows when giving falls, and never runs into debt (Rom. 13:8; Luke 14:28).
- **An open account.** A public page shows each month what was given and what was spent, and on what. "Avoiding this, that no man should blame us in this abundance which is administered by us: providing for honest things, not only in the sight of the Lord, but also in the sight of men" (2 Cor. 8:20–21; Neh. 13:13). It shows totals only, never a giver's name.
- **Where people give.** On the website. Apple lets only an approved nonprofit take gifts inside an app, and then only through Apple Pay. Other apps raising money must be free and take gifts outside the app, as in Safari. So until the nonprofit is approved, the apps show no request for gifts beyond what the stores allow; afterwards, giving inside the iPhone app through Apple Pay becomes possible. Google's rules are to be read when the Android app is built.
- **Gifts for a church's own people.** A church may give for its own members and receive invites for them. Their sessions are paid from its gift.
- **A trainee's own Claude plan,** for those who already pay for Claude, still works as today, and costs the fund nothing.

**Until the nonprofit exists.** Gifts given to the author personally are not tax-deductible for the giver, and may count as his income. A fiscal sponsor, an existing nonprofit that receives gifts on a project's behalf, could take them in the meantime. This is general knowledge, not advice; a lawyer or accountant should confirm it before the first gift is asked for (section 9, item 8).

To ask, since I could not confirm either: whether Anthropic gives nonprofits a lower price on API use, and whether Cloudflare's free protection programme for at-risk groups would take this work.

**His Claude usage.** The agents and tests share the author's Max plan with his own work. That plan has a limit for every five hours and one for each week, and both stop work when they are reached. As far as I can tell, his own sessions draw on the same limits; Anthropic's pages do not say so plainly for Max.

**His own use comes first, then each project's share.** This project is his main use today, but he will add others, and he also uses Claude for tasks of his own. So the plan to divide usage is the same for every project, and it belongs in the foundations repo, not here:

- **A reserve for him.** A set part of each week's limit is never spent by automation in any project. It covers his own sessions, including the random tasks he does.
- **A share for each project** of what remains, in one file in foundations that only he changes. Today this project's share is nearly all of it. When he adds a project, he changes one line, and every project's agents keep to their new share at once.
- **The same rules in every project:** measure each run, stop at the limit, run heavy work at night, extra usage off (below). Foundations holds these, so each project's plan names only what is its own: its share, and its order of spending.
- **When he is working, automation yields.** One switch in foundations pauses the agents of every project, for a day of heavy work of his own. Each project's kill switch (section 8) still stops that project alone.

**How usage is measured.** No command gives a job the plan's usage: I tested this, and in a script Claude Code's `/usage` reports only that run's own tokens. But his usage page (Settings, Usage) shows it, and a Claude session on his computer, using his browser where he is signed in, can read that page as he does (the author's suggestion, Nov 28, 2026). So:

- **A reader on his computer.** A session scheduled on his computer opens the usage page every few hours, and before each heavy run, and copies down only what it shows: the share of the five-hour limit and of the week's limit used, and when each resets. It writes those figures, and nothing else, to a private place every project's agents can read, such as a small private repo. Agents check it before they start, and stop if his reserve is near.
- **Kept to that one page.** That session is signed in as him, so it could do anything his account can: change billing, read his chats, turn on extra usage. So it is given one task, to open that one address and read it; it follows no link, types nothing and changes nothing; and it reads no untrusted text, so nothing can be planted in what it sees. It is his own scheduled session, never one of the GitHub agents.
- **If the reading fails or is old,** because his computer is off, the browser is closed, or the page has changed, agents treat the figure as unknown and keep to the stricter of their share and the ledger below. A missing reading never lets them spend more.
- **A ledger still divides it between projects.** The page shows his account's total, not which project used it. So each run still records the tokens it used, with its project's name, and the reader's figures turn the ledger's share into the real share. He no longer compares them by hand.
- **On an API key, all of this is exact.** Each project gets its own workspace at Anthropic, with a spending limit that Anthropic itself enforces, and Anthropic's usage report shows what each workspace spent. This is one more reason to move the steady load to an API key (below).

The reader and its private place belong in foundations with the reserve and the shares, since every project uses them.

**Within this project's share:**

- **Stop at the limit.** When any run is told it has reached the five-hour or weekly limit, every agent stops until that limit resets. None retries in a loop, since that would only keep him from his own work.
- **Heavy runs at night.** The full measure at release and other long jobs run in hours when he does not use Claude, so the five-hour window has reset by morning.
- **Spend in this order when usage is short:** first the release, its checks and the hostile tests; then fixes from trainees' findings; then reviewers' requests; then new topics and translations; then improvements. Work drops from the bottom.
- **Cheapest that does the job.** Haiku for sorting, labelling and comparing; Sonnet for most writing; Opus only for grading and the doctrine review; low effort unless the measure shows more is needed. A translation is sent a whole file at a time, not a passage at a time, so the three steps of section 5 cost three calls per file.
- **Extra usage stays off.** A Max plan can buy usage beyond its limits. Left off, an overrun stops instead of billing him (section 13, open question 12).

**In time, the steady load moves to an API key.** Anthropic's terms say a plan's limits "assume ordinary, individual usage," and that a product must use an API key; Anthropic may act on this without notice. A small amount of automated work he directs is close to his ordinary use. Agents improving a public tool all week are not clearly so. Moving that load to an API key also makes the Batch API's half price and controlled caching possible, which a plan's token does not allow. The source is the monthly API credit that Anthropic has said Max plans receive, if he can claim it (the measure plan has waited on this too), and then the donations. Until then the share above keeps the risk small, and his own use of Claude is never at stake.

**Guards against a runaway bill:** the allowances above; an alert at each provider; the refusal to send any batch of tests over its cap; the hard limit at Anthropic.

## 11. The stages

Each stage ends in a release, and the next opens only when its gate is met. Stages 2, 3 and 5 can overlap, since agents do the building; where the author's time is short, the order below is the order of priority. I give no dates: the pace is set chiefly by his reviewing time, the reviewers he finds, and the stores' own reviews, and "if the Lord will, we shall live, and do this, or that" (Jas. 4:15; Prov. 16:9).

| Stage | What is built | Gate to the next |
| --- | --- | --- |
| **0. Finish the base** | Steps 2 to 7 of `measure/PLAN.md`, with the author's part in GitHub's settings. The security basics that cost nothing: keys on every account, a second owner, pinned CI actions, `SECURITY.md`. The held-back tests. The planner, the keeper and the kill switch. In foundations: the reserve, the shares, the usage rules, the reader of his usage page and the switch that pauses every project's agents. Here: the ledger and the stop at the limit. The repo moved into a GitHub organization. Begin now, since they take longest: forming the nonprofit, or finding a fiscal sponsor meanwhile; the search for Spanish reviewers; the lawyer's reading | A release has moved `main` by itself; a Tier 1 change has merged itself; the author has stopped an agent with the switch |
| **1. Open the English site safely** | The privacy notice and consent; deleting a person's records; fixed pieces served with no model call; streaming, so the coach answers sooner; the installable web app; the donation page and its open account; invite chains; the challenge against scripts; the hostile tests; the cost report | Twenty-five trainees from outside the author's circle have trained for a month within budget; the real cost of a trainee is known; no trainee's words have leaked |
| **2. Any topic** | The new layout and manifest; the quotation check for every registered text; the topic drafter and source checker; each topic's standard tests; a topic chooser; the statement of what is affirmed. First topics: the two the author named, the deity of Christ for Jehovah's Witnesses and child marriage for Islam | Two new topics have been released through the pipeline, and the author's time on each is known |
| **3. Phone apps** | Before it begins: the nonprofit holds the developer accounts. The engine's written contract; the iPhone and Android apps; the app lock and plain icon; the scripted session in CI; test releases, then the stores. The CarPlay request is sent at the start of this stage | Both stores have accepted the app; a trainee has passed a stage on each |
| **4. The car** | CarPlay screens; the Android car path as found then; the car mode the author chose | Checked by a person in a real car on each platform |
| **5. Spanish** | The first other language, a pilot, through all eight items of section 5, on the web app first. Then Chinese, Tagalog and the rest, in the order of section 5 | A group of its speakers has passed a stage, and both reviewers have signed |
| **6. Many hands** | More topics and languages at a steady pace; reviewers for groups; tools for a trainer to follow those he trains, with their consent; more churches giving for their own people | None: this is the work itself |

## 12. Risks this plan cannot remove

- **A store may refuse or remove the app,** or Apple may refuse the car entitlement. The web app is the answer, not a cure.
- **A language the author cannot read rests on two reviewers and on the tests.** If no two sound reviewers can be found, that language should wait.
- **The coach's live remarks are composed by a model.** Tests reduce the errors; they do not end them. The more of the teaching that is fixed and approved, the smaller this risk.
- **A trainee in a hostile country takes a real risk** that no design removes. The plan lowers it and tells him the truth about it.
- **His Max plan bounds the agents.** "Constantly" will mean as much as the share in section 10 allows, until the steady load moves to an API key. And Anthropic could limit automated use of a plan without notice.
- **Costs here are estimates** until the site has real trainees.

## 13. Decisions for the author

**Decided** (Nov 28, 2026):

| Question | His answer | Where it is in the plan |
| --- | --- | --- |
| A trainee who names only a group | Goes to its main topic, such as the Islamic Dilemma for Islam | Section 4 |
| Who pays for trainees' sessions | Donations | Section 10 |
| Who owns the accounts | A nonprofit, to be formed | Sections 9, 10, 11 |
| Are trainees told their sessions may be read | Yes, and each chooses whether to share his. This replaces his decision of Nov 27, 2026 (`measure/PLAN.md`, end of section 6), which was made for five invited testers. That line is to be changed when the plan is approved | Section 9 |
| Reviewers | They ask by issue, and agents handle the issues; another reviewer approves each change on its pull request | Section 8 |
| Order of languages | By how many people in the United States speak them: Spanish first | Section 5 |
| Who changes the plans | Only he, or Claude sessions he directs | Section 8 |

**Still open.** Each has my recommendation first.

1. **Who may train?** By invite, from him, a church or someone already training, not open sign-up, until the cost and the abuse are known (section 9).
2. **Is the tool offered where it is dangerous to have?** Yes, with the plain warning and the protections of section 9, leaving the judgment to the believers there.
3. **Will he write the statement of what the boot camp affirms and denies,** against which every content change is checked (section 7)? Yes.
4. **Which Bible for each language?** Those suggested in section 5, each confirmed with that language's reviewers.
5. **Two native apps, or one shared codebase?** Two native apps (section 6).
6. **May the *Apologetics SOPs* doc stop mirroring every file?** Yes: with many topics and languages its tabs cannot keep up. A reading copy generated from the repo replaces them, and the doc keeps only his training log.
7. **What may be done in the car?** Lessons, review and verse drills by default; full practice rounds only if the trainee turns them on.
8. **Which topics first?** The two he named, then the queue as he orders it.
9. **May the content move to the new layout** (section 4), by the careful path described there? Yes.
10. **May a held-back set of tests be kept in a private repo?** Yes (section 7).
11. **May the repo move into a GitHub organization,** so that two-factor sign-in can be required of reviewers (section 8)? Yes.
12. **How is his usage divided?** In foundations, by him: a reserve for his own sessions and tasks, then a share for each project. To begin, half of each week's limit as his reserve and the other half to this project; he resets both from the ledger as he adds projects. Extra usage off. And he claims the Max plan's monthly API credit, if it is offered, so that the steady load can move to an API key, with a workspace for each project (section 10).

## 14. What the author does himself

- Answers what is still open in section 13, and approves the plan.
- In GitHub's settings, turns on the rules that lock the plans (section 8, "The plans are locked").
- Finishes his part of `measure/PLAN.md`, section 9, on which stage 0 depends.
- Puts a key on each account and names a second owner.
- Forms the nonprofit, or finds a fiscal sponsor meanwhile, and finds the Spanish reviewers.
- Approves the fixed pieces now in draft, which lowers the cost at once.
- Sets his reserve and each project's share in foundations, and changes them as he adds projects. Leaves his computer on, with the browser signed in, where the reader runs. Claims the Max plan's API credit, if it is offered.
- Approves each topic's teaching, and reads the weekly summary.
- Enrols in Apple's and Google's developer programs when stage 3 begins.

The first step after approval is stage 0: to finish the base the rest stands on, so that every later change, in any topic, language or app, is proved before a trainee hears it, and he is sent out with what is true.

## Sources

Checked on Nov 28, 2026. Where a fact above is marked as from memory or from press reports, it is to be confirmed at the source before anything is built on it.

- CarPlay's category for voice-based conversational apps: [9to5Mac](https://9to5mac.com/2026/02/18/ios-26-4-adds-support-for-voice-based-ai-apps-to-carplay/), [MacRumors](https://www.macrumors.com/2026/02/18/ios-26-4-carplay-support/), [AppleInsider](https://appleinsider.com/articles/26/02/18/ai-agents-are-coming-to-carplay-but-theyre-not-getting-the-keys)
- Android Auto's app categories: [Android for Cars overview](https://developer.android.com/auto/overview.html), [Android Developers Blog, I/O 2025](https://android-developers.googleblog.com/2025/05/android-for-cars-google-io-2025.html)
- Store rules on religion: [Apple's App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/), [Google Play's policy](https://www.support.google.com/googleplay/android-developer/answer/9878810)
- Apple's fee waiver: [Apple's account help](https://developer.apple.com/support/fee-waiver)
- Apple's rules on gifts in apps, as quoted in Apple's developer forums: [3.2.1(vi)](https://origin-devforums.apple.com/forums/profile/weka), [3.2.2](https://developer.apple.com/forums/thread/101502); to be read in the guidelines themselves
- Languages spoken at home in the United States: [Census Bureau, Dec 2023](https://census.gov/newsroom/press-releases/2023/language-at-home-acs-5-year.html); the order after the first three from [Wikipedia's summary of the same survey](https://en.wikipedia.org/wiki/Languages_of_the_United_States)
- Cloudflare's prices: [Workers](https://developers.cloudflare.com/workers/platform/pricing/), [D1](https://developers.cloudflare.com/d1/platform/pricing/)
- His Max plan: [its limits](https://support.claude.com/en/articles/11049741), [extra usage](https://support.claude.com/en/articles/12429409-extra-usage-for-paid-claude-plans), [the Agent SDK and `claude -p` on a plan](https://support.claude.com/en/articles/15036540-use-the-agent-sdk-with-your-claude-plan), [what Claude Code reports](https://code.claude.com/docs/en/costs.md), [Claude Code in GitHub Actions](https://code.claude.com/docs/en/github-actions.md), [the terms on subscription use](https://code.claude.com/docs/en/legal-and-compliance.md)
- Model prices, caching and batches: the design-principles reference for applications on the Claude API (refreshed Nov 27, 2026), and `site/src/pricing.ts`
- Agent design, security, cloud, CI and interface principles: the design-principles references of the same date
