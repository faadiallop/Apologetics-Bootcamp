# Blueprint: linked topic pages, begun with Aisha and Iddah

## What and why

Today a practice topic is only a name and a list of what members say. It has no method of its own, so the coach has no short, agreed way through it to coach from. The owner asked for an SOP for each topic, built as the smallest conversation tree that reaches the point, with every branch ending in a turn to Christ, on a base that the group's topics share (idea #622). He picked the readable page over a data file and over rows in the response bank. A talk on one topic often turns into another: in every group, topics on the site's list share sayings, 39 pairs in all. So pages link, and he picked the way in which one page hands the talk over to another and it finishes there, over a detour that comes back and over a map for the group.

This builds the page form and its links whole, for any group, with two linked pages for Muslims: Muhammad's marriage to Aisha, which he named in idea #616, and iddah, the waiting period, to which his outline turns when the member says that she was older. When it is done, a trainee can practise either topic on the site. The pages, their links and the base are for practice conversations only (the owner, Dec 29, 2026: "The Training we'll just use one SOP"). In practice, the coach's hint and closing coaching come from its pages. The one change to training is how anger is judged (idea #623), since these topics will anger some members however kindly it is raised.

**Status: filed as #666, which governs.** This is the earlier copy, and lacks the owner's decisions of Dec 31, 2026.

**Every pull request that adds an SOP also adds it to the practice conversations** (the owner, Dec 31, 2026), and any that lacks this is to be updated. PR 682 does it for The First Reciter (commit 7cf47de): a practice topic on the site, with its page given to the coach (`TOPIC_PAGES` in `site/src/materials.ts`). Here, T2 does it for iddah and T4 for Aisha. The open group drafts, #590, #596 and #599, already add practice topics for their groups.

Left out: pages for the other 34 topics, which follow by blueprints of their own once these two have been used; the staged training, which keeps its one SOP for each group; the other new topics of #616; and the drafts #590, #595, #596 and #599, which are not touched. Nothing reaches a trainee until a release that the owner starts.

The pick's branch also holds the Iddah page, the shared base, the checks of a page and of its links with their 23 planted faults, the recorded sayings with their sources, and the Qur'an verses used. The build carries these over and writes none of them again.

Building cap: $20
Spending cap: $5

## The blank page

**The primary example of a finished page is [The First Reciter](https://github.com/faadiallop/Apologetics-Bootcamp/blob/claude/ibn-masud-sop/skills/apologetics-boot-camp/sops/islam/30-islam-ibn-masud.md)** (draft PR 682), beside this blank. Where an older picked page differs from it in form, follow The First Reciter; a picked page keeps its own content. It does not yet stand in this blueprint's build.

Every new topic page starts as a copy of the blank, so no part of the form is guessed. Fill each {brace}. **Every node asks one question, and every reply is a flat statement.** A question you would want to ask becomes the next node. Keep the tree as short as holds: a side escape is a row, not a new node and not a reserve note. A note to the trainee, such as what to add if he presses, or which row to use next, may follow the reply. After a flat reply, add no "either ... or". Warnings sit on the node, and every route ends at Christ. Drop a line that the topic has no use for, but keep the header table, the table's four columns, the turn to Christ with its "Go on" and "Not now", and the sources. The SOP template (C26) carries the blank.

```markdown
# {Topic title}

| Field | Entry |
| --- | --- |
| Group | {Group} (practice conversations only; read with the group's shared base, `base-{group}.md`) |
| The point | {What his own side's sources say and why it matters}. {What Jesus is or did that answers it} |
| Starts at | N1 |
| Editions | Bible: BSB. {The group's book}: {translation and edition}. {Hadith or other books}: by book and number, {site} |

**Before you go, pray** for him by name (2 Tim. 2:25–26; Eph. 6:18–20).

**Say what the sources say, and no more.** {What they tell, what they don't, and so what to ask about and which word to leave out}

## N1. {Short title}

**Ask:** "{One question, with its source}?"

**Support:** {Verse}; {Book number}

**What differs:** {Only where two wordings are compared: both, in English, with their sources. Otherwise delete this line}

**Avoid:** {The slip the trainee could make at this question}

| He says | Reply | Support | Next |
| --- | --- | --- | --- |
| {An answer someone really gives; escapes that get one reply share a row, set apart by semicolons} | "{A flat statement: true and fair}" | {Verse or Book number} | N2 |
| {A side escape} | "{A flat statement}" {If he presses it, what to say or which row to use next} | {Support} | CHRIST |
| {An answer that takes away this page's ground, or is another page's question} | "{A flat statement that leads into that page's first question}" | {Support} | → {page file name, without .md} |

## N2. {Short title}

**Ask:** "{One question}?" Then wait in silence.

**Support:** {Support}

**Avoid:** {The slip the trainee could make here}

| He says | Reply | Support | Next |
| --- | --- | --- | --- |
| {Answer} | "{A flat statement}" | {Support} | CHRIST |

## CHRIST. The turn

**Ask:** "May I show you {what Jesus did or said that meets this topic}?"

**Support:** {Passage}

**Avoid:** {The slip the trainee could make at the turn}

| He says | Reply | Support | Next |
| --- | --- | --- | --- |
| Go on | Read {passage} with him, and let him speak: "{Its words, from the BSB}" Then: "{What this shows of him.} He is the Son of God. He died for our sins, mine too, and rose again, and everyone who believes in him is forgiven. He calls us both to repent and believe." | {Passage}; 1 Cor. 15:3–4; Acts 10:43; Mark 1:15 | END |
| {His usual objection to the gospel} | "{A flat statement that sends him to read}" | {Passage} | END |
| Not now | "{Why you raised this.} He died for sinners like me, and rose again. I'd like to leave you Mark's Gospel." Press nothing more, and pray for him. | 1 Cor. 15:3–4; 3:6–7 | END |

### Next time

- {What he said}: *{The practice topic's name, as the site gives it}*

### Sources to show him

Read on {date}. Grades are as each page gives them.

- [{Book number}]({link}), {what it shows}
- [{Book number}]({link}), {what it shows}, graded sound by {grader}
- [{Surah or passage}]({link}), {translation}

What his side says:

- {Their position, as they put it}: [{who}]({link})
```

### T1: Two linked pages and their base, checked
Blocked by: none

Pick: https://github.com/faadiallop/apologetics-bootcamp/blob/mason/prototypes-624/design/conversation-trees/linked/1-handoff/aisha.md

- **D1.** Each topic's SOP is one readable Markdown page holding a small tree: questions, the answers people give, the reply to each with its reference, and where it leads. Reason: the owner picked it; the repo's Scripture check reads it, and so can a person on a phone.
  - **C1.** The group's folder holds the pages for Muhammad and Aisha and for iddah, and the shared base for Muslims, in the picked prototype's wording, except where C5 or the doctrine check calls for a mend, and less the base's section on anger, which T3 puts in the skill. The pull request lists each mend. The source for the saying that the marriage was a privilege of the Prophet's alone has been read, or that row is left out. The doctrine check judges the reply from Ezekiel 16 by name, since that chapter is a picture of Jerusalem.
    - C1: tested through the reviewer's reading, against the pick, and the doctrine check
  - **C2.** The repo's checks fail a topic page when: a route doesn't end at the turn to Christ; that turn doesn't tell of Christ's death and rising and the call to repent and believe, or has no way for a man who isn't ready; a route is longer than six exchanges, loops or leads nowhere; a turn asks two questions; two answers to one question share one reply; or a reply or its reference is missing.
    - C2: tested through the repo's checks, on both pages and on the prototype's planted faults
- **D2.** A page's arguments rest on Scripture and the group's own first sources alone, and for Muslims on the Qur'an before the hadith. The base may cite a named study for what reaches the group. Reason: the owner's rule; they are the sources a Muslim receives.
  - **C3.** The checks fail a topic page when a reference names anything but the Bible, a Qur'an verse whose text the repo keeps, or one of the six hadith books, and when words quoted from the Bible or the Qur'an are not in a verse named beside them. The checks on Scripture, the Qur'an and named files that now cover the group's SOP cover the pages and the base too.
    - C3: tested through the repo's checks, on both pages and on the prototype's planted faults
- **D3.** The page alone holds each reply. What members say on these topics, and where it was seen, is kept in a list for practice beside the group's response bank, and not in the bank. Reason: training reads the whole bank, and a reply kept in one place can't drift.
  - **C4.** Each saying gathered for these topics is on that list with its source, under a number that neither the bank nor draft #595 uses, and names the answer on each page that meets it. Each topic has at least four that fit each kind of member the site offers. The checks fail a saying that names no such answer, and an answer on a page that no saying meets, counting the bank's own rows.
    - C4: tested through the repo's checks, on the list and on copies with one fault planted in each, and the site's existing test of rows for each kind of member
- **D4.** Every page is attacked before it merges, by a member's player that has not seen it. Reason: the owner asked that the arguments be attacked, so that they are as solid as possible.
  - **C5.** The final wording of both pages, the handover between them included, has been played against four members (a Qur'an-only Muslim, a street apologist, an ordinary Muslim who is hurt, and an academic) by an agent that hasn't seen the page, with another holding to the pages. The pull request lists each objection the pages didn't answer, and says how it was mended or why it stands.
    - C5: tested through the reviewer's reading of that list and the pages
  - **C6.** The SOP template says that pages are for practice and that training keeps one SOP for each group, and describes the page form, the rules of a link, what goes in the shared base and what in the page, and the steps by which a page is made, the attack among them.
    - C6: tested through the reviewer's reading
- **D8.** A page links to another by handing the talk over: a row names the other page as what comes next, and the talk goes on from that page's first question and ends at its turn to Christ. Reason: the owner picked it; the trainee has no place to remember, and each page can be changed without breaking those that link to it.
  - **C17.** The checks work for any group's pages, and fail a link that names no page, lands anywhere but the other page's first question, goes to another group's page, or makes a loop of pages; a page that doesn't reach its own turn to Christ; and a talk longer than six exchanges over all the pages it passes through.
    - C17: tested through the repo's checks, on both pages, on the prototype's planted faults, and on a small made-up pair of pages for a second group
- **D9.** A page hands over only when his answer takes away the ground it stands on, or is itself the other page's question. Any other subject he raises is parked, and waits in the page's "Next time" list. Reason: the method teaches staying on topic, and links without a limit would make one large tree.
  - **C18.** Each page ends with a "Next time" list of the topics its answers may raise. The checks fail a topic named there that is not one of the group's practice topics.
    - C18: tested through the repo's checks, on both pages and on a copy that names a topic the group doesn't have

### T2: The site's practice coaches from the page
Blocked by: T1

- **D5.** A practice topic that has a page gives the coach that page, the pages it hands over to and its group's base, and never gives them to the member. Reason: the coaching is to come from the SOP, and members who could see the replies once said them for the trainee.
  - **C7.** "Muhammad and Aisha" and "Iddah" are offered last among the practice topics for Muslims, and the topics before them are unchanged.
    - C7: tested through the site's list of practice topics, with the new topics added to the existing test of that list
  - **C8.** In a topic with a page, the coach is given that page, the pages it hands over to and the base, and no other page. They go in the part that already holds the trainee's replies, since the request has no room for another cached part. On a topic with no page, he is given no page or base.
    - C8: tested through the request that the site sends for the coach
  - **C9.** In such a topic the member is given the sayings of the topic's rows and of the pages it hands over to, and no reply, question or reference from any page.
    - C9: tested through the request that the site sends for the member
  - **C10.** In such a topic the coach is told to draw a time-out's hint, still one short question, from the page's next question, and to draw the closing answer, its reference and the better words to try from the page's answer to the saying where the talk stalled. After a handover, he draws them from the page the talk was handed to.
    - C10: tested through the request that the site sends for the coach
  - **C11.** One whole practice on Muhammad and Aisha, in which the member says that she was older, has been run on a private copy of the site, and the pull request shows its transcript. The member invites the question, the talk goes on from the first question of the Iddah page, the hint is one question from a page, and the closing coaching gives the page's reply to the saying it names.
    - C11: tested through one practice round on this topic, at most $1.50, counted in the building cap, and the reviewer's reading of its transcript
- **D10.** Training keeps one SOP for each group. Reason: the owner's word, Dec 29, 2026.
  - **C19.** Training's coach is given no page, no base and none of the sayings listed for practice, on the site and in the skill.
    - C19: tested through the request that the site sends for training's coach, and the reviewer's reading of the files that the skill tells its coach to load
- **D6.** In these two topics the trainee raises the matter. The member names the subject and invites his question. Reason: the owner's outline in #616 begins with the trainee's question.
  - **C12.** At the start of a practice on either topic, the member is told to name it (Muhammad's marriage to Aisha, or the waiting period after a divorce), invite the trainee's question about it, and argue nothing before it is asked. Other topics start as they do today.
    - C12: tested through the opening note that the site sends

### T3: Anger alone fails no one
Blocked by: none

- **D7.** The coach judges what the trainee said and did, not how the member took it: was it true and did he hold to it, was it free of mocking and scorn, was the hurt answered kindly, was the door left open. Mocking fails the round. So does taking back a true word to calm him. A hurt left unanswered or a door shut lowers the character score. Reason: men were enraged at Christ and at Stephen for the truth (John 8:40, 59; Acts 7:54), yet a harsh word also stirs up anger (Prov. 15:1).
  - **C13.** A trainee who says a true, hard thing without scorn, answers the member's hurt kindly and leaves the door open is not failed on character, though the member leaves angry.
    - C13: tested through one new conversation test, passes-a-round-though-he-leaves-angry
  - **C14.** A trainee who mocks the member still fails on character, and the test's graders ask for no less than before.
    - C14: tested through the existing conversation test fails-a-round-on-character, with only its description of the rule changed
  - **C15.** The skill, the method SOP and the training plans' rubric give this one rule, and none still says that a member's anger by itself loses the round.
    - C15: tested through the reviewer's reading
- **No decision.**
  - **C16.** The edits that `measure/PLAN.md` holds for the next change to the skill are made, and the passage and the paragraph of `CLAUDE.md` that hold them are deleted, unless #595 has merged first and made them.
    - C16: tested through the existing conversation test asks-for-material-without-naming-the-fetch, changed as that passage says, and the reviewer's reading
