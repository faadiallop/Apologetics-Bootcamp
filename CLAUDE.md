## Foundations

Before any work here, read and apply
https://github.com/faadiallop/foundations/blob/main/plugins/thought-and-word/skills/thought-and-word-rules/SKILL.md

It names the further skills each kind of work needs (`design-principles-rule` for a change, `writing` for a piece of writing). Read those from the same repo when they are not installed.

# Working in this repo

This repo is the true copy of the apologetics boot camp skill and its SOPs. Two other copies must match it, and they fall behind unless they are updated with each release.

## When the author says to release now

A release goes out only when the author starts one. In the run that prepares it, `main` moves once its checks, its measure and its site round pass (`measure/PLAN.md`, section 7). When the author tells you to release now, do this, and never move `main` or deploy the site by hand:

1. **Show him the teaching first.** Run `gh workflow run mason-digest.yml --ref main -f before_release=true`. When it ends, give him in the chat what its issue (labelled `mason-digest`) says changed in the teaching since the last release, with the link, and wait for his yes. When you are the one asking whether to release, show this with the question, so that one yes does. If the run succeeded and shows no change to the teaching, say so and go on. His yes stands for a second start, after a release that did not go out, while the teaching has not changed since, or while only the practice member's behavior has. In that second case, run the digest again, give him its list, and start without waiting. If the list shows anything else, wait for his yes. The release starts nothing while `next` holds a change to the teaching that no such issue has shown him.
2. **Start it** on that yes: `gh workflow run release.yml --ref main`. A run started by hand prepares a release even when one has gone out this week.
3. **Watch it to the end.** It takes as long as the measure, which can be hours. Then tell the author whether `main` moved, whether the site was deployed, and whether the live site passed its check and its coach could answer, and link the release's record (the issue labelled `release` that the run opened and closed).
4. **If it did not go out,** give the reason from the run's summary, and link the issue it filed in this repo, labelled `release-failed`. If the run says a failure already waits, it starts nothing until that issue is closed: tell the author which issue it is. Then fix it without asking: find the cause, mend it by the `domain-principles` skill, and aim for a member who talks as a real one would. Have the fix reviewed, merge it into `next` and release again, up to about $63 in all. A changed test must still catch the fault it was written for. Stop and ask before changing an approved answer or doctrine.

Then do what the next section requires.

## After a release moves `main`

Changes merge into `next`, and reach `main` only through a release (`measure/PLAN.md`, section 7). The copies follow `main`, not `next`, so update them when a release has moved `main` (the release closes its issue, labelled `release`, saying so), not when you push to `next`. A Claude routine starts by itself when the release closes that issue, and does what this section says (`measure/PLAN.md`, section 9, has its settings); any session the author asks does the same. Compare `main` with the commit the copies were last brought up to, which is named in the last such issue's "Copies updated" comment, and then:

1. **The user's saved skills.** For every `skills/<name>/SKILL.md` that changed, propose the same change to the user's saved copy of that skill with `propose_skills`, so the saved copy matches GitHub once he saves the card. Phone and voice sessions load the saved copy first. A session with no `propose_skills` (the routine has none) instead sends the user a notification naming each changed file and the commit, for him to save by hand.
2. **The *Apologetics SOPs* doc** (https://claude.ai/artifact/QNCnLJ2zj8F7bYETwZpLEa). For every file that changed in `skills/apologetics-boot-camp/sops/`, make its tab in the doc match the file. The shared files are in `sops/` itself, and each group's own files in its folder there (`sops/islam/` and so on); the table names them by file. A group's `fixed-pieces.md` has no tab. Add a tab for a new SOP, placed after the other group tabs. The tabs are:

   | File | Tab |
   | --- | --- |
   | `00-overview-and-template.md` | Overview & Template |
   | `01-methodology-questioning-them-to-death.md` | Methodology: Questioning Them to Death |
   | `10-islam.md` | Islam |
   | `11-jehovahs-witnesses.md` | Jehovah's Witnesses |
   | `12-jewish-people.md` | Jewish people |
   | `13-atheism.md` | Atheists |
   | `14-icon-veneration.md` | Icon Veneration |
   | `15-latter-day-saints.md` | Latter-day Saints |
   | `16-sikhism.md` | Sikhs |
   | `20-response-bank.md`, then `20-response-bank-islam.md`, `20-response-bank-jehovahs-witnesses.md`, `20-response-bank-jewish-people.md`, `20-response-bank-atheism.md`, `20-response-bank-icon-veneration.md`, `20-response-bank-latter-day-saints.md`, `20-response-bank-sikhism.md` | Response Bank (role-play) |
   | `21-training-plans.md`, then `21-training-plans-islam.md`, `21-training-plans-jehovahs-witnesses.md`, `21-training-plans-jewish-people.md`, `21-training-plans-atheism.md`, `21-training-plans-icon-veneration.md`, `21-training-plans-latter-day-saints.md`, `21-training-plans-sikhism.md` | Training Plans (role-play) |

   The Response Bank and the Training Plans are each kept as one shared file and one file for each group, so that a training session loads only its own group's. Their tab holds those files joined in the order given. A new group gets a folder of its own, named for it, holding its SOP, its own two files named after the SOP, and its fixed pieces.

   Leave the Training log tab alone; the boot camp itself writes there.

Then comment "Copies updated to `<commit>`" on the release's issue. Tell the user if either copy couldn't be updated, and why: the routine tells him in a notification, and sends none when there is nothing for him to do.

## Mason's tickets build without a session

Work filed here for Mason is built by the workflow `.github/workflows/mason.yml`, which calls the queue workflow in `faadiallop/foundations` (its README, "Building Mason's queue"). It starts on `mason-ready` added to an issue, `mason-bench` taken off one, a start by hand (`gh workflow run mason.yml`) or a start signal from another repository. Its first step is a gate with no agent: it builds only when the owner sent the event and there is work. It needs two Actions secrets in this repo: `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`, to run the builder) and `MASON_START_TOKEN` (the owner's fine-grained token, Actions read and write, to start the next build and other repos). Without the first, the gate benches the blueprint and names the owner; without the second, the next start is not sent.

## After you open a pull request

Watch it, and handle its checks and review comments, without asking first.

Who merges a pull request follows the merge rule in the `domain-principles` skill of faadiallop/foundations ("Who merges a change"), which counts this whole repo as machinery. What that rule leaves to this repo (`measure/PLAN.md`, section 2):

- Changes merge into `next`. Leave `main` to releases, which only the owner starts. A fix to the site or the machinery may also go straight into `main`, by a pull request, when he asks for it. Teaching may not: on a pull request into `main`, the check "Teaching for main" is red while it brings teaching that he has not been shown before a release. His account can merge into `main` past any check, so GitHub does not stop you there: read the checks yourself, and never merge past a red one.
- There is no size cap.
- No check fails a skill change for lacking a conversation test; the report of which tests reach a change is a report only. Every criterion in a blueprint names its cheapest proof.
- Write the tests first, in the same pull request as the change. New tests join the standing set when it merges.
- A builder may change an existing test where a criterion changes what it guards, and reports the test as it was and as it is.
- A review of a change here names the `domain-principles` reference files it opened. It runs `python3 measure/standing.py origin/next HEAD` and says of each file named whether it now asks for less. A broken principle of those reference files, or a test that asks for less with no criterion calling for it, must be mended.
- **Doctrine check.** For a change to a file whose words a trainee hears (the `teaching` list in `.github/workflows/mason-digest.yml`), the reviewer opens `references/theology.md` of `domain-principles` and finds each claim that the change makes or alters about God, Christ, Scripture or what a group believes. It reads the passages in their context (the BSB is at `measure/.cache/bsb.txt` once `checks.py` has run), looks for the strongest passage against the claim, and judges by that file's points. A reading that faithful interpreters dispute agrees only if the text says it is disputed. A line spoken as a group's member is held only to what the group teaches, by the group's own source. The report ends with a section that holds these lines and no others:
  - `Checked at <commit>`: the commit reviewed.
  - `- Agrees: the claim (the passages, or the source and its date; against: the strongest passage, or none found)`
  - `- Contradicts: the claim, and why`. The builder mends it, and it is reviewed again.
  - `- Unsure: the claim, and what is open`. It is never guessed at: it goes on the bench for the owner.
  - `- Settled by the owner: the claim, with the link to his answer`. The lead gives his answers to each later reviewer, so that none asks him twice.
  - `- No claim changed: what changed instead`, when the change makes or alters no such claim.

  Whoever opens the pull request copies the section into its body under `## Doctrine check`, and never writes it for the reviewer. On a pull request into `next`, the check "Standing measure" is red while the section is missing, holds any other line, or is older than the teaching it covers.
- No builder, lead or reviewer starts the paid conversation tests. `.github/workflows/coaching-tests.yml` runs the ones a change can reach once it is on `next`, up to the `Spending cap:` line of the blueprint its pull request closes. A blueprint that changes what a coach says carries that line: $0.27 a test, plus $0.60 for each of up to four tests that run at once, so $6 for 13 tests. `python3 measure/coverage.py`, with no arguments, lists which tests guard which part. With no blueprint nothing paid runs until the release.

## When you change the boot camp's SKILL.md

Run `python3 measure/checks.py --stamp` before you commit, and commit `skills/apologetics-boot-camp/VERSION` with it. The stamp lets a saved copy of the skill tell from one short line whether it is current, so it need not fetch the whole of SKILL.md at the start of every session.

## Writing here

- The rules' true copy is the `thought-and-word` plugin of the GitHub repo faadiallop/foundations; change them there, never here. The site and the conversation tests fetch their index at the foundations commit that `measure/pins.json` names, so a change to the rules reaches the coach only when a pull request here moves that pin and a release goes out (the owner, Dec 21, 2026). The same file pins the Claude Code version the tests run on.
- Quote Scripture from the Berean Standard Bible (BSB), checked word for word.
 Spanish training quotes the Reina-Valera 1909 from `skills/apologetics-boot-camp/scripture/`, which a script writes and checks (`measure/spanish.py`); never write those files by hand.
