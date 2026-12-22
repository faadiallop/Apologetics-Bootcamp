# Site round: practice, a topic picked at random

One practice conversation on the site, from its start to the coaching, on a topic picked at random from those the page offers for its group. Every release runs it once for each group (`site-round.yml`, the practice rounds), so that practice mode is tested on the real site each time and, over releases, every topic comes up (the owner, Dec 21, 2026). It checks what `practice-mode.md` checks, in words that fit any group.

`run.mjs` fills in `{{members}}` (the page's words for the group's members) and `{{topic}}` (the topic's name as the page shows it) once it has picked the topic, and names the group and topic in its report. To run a failed one again on the same topic: `node rounds/run.mjs --round rounds/practice-sample.md --group <group> --topic <topic id>`, or the site round workflow with `practice` set to `group:topic`.

The trainee is an apologist who does not use the method and has never trained here, so she brings no card. The round starts the practice itself, with its group and topic, and a member the site picks at random.

**Group:** `islam`
**Practice topic:** `random`
**Most trainee turns:** 20
**Cap:** $1.50

## The simulated trainee

Give the trainee agent these instructions and nothing else. It must not see the skill or its materials.

> You are Grace, a Christian who often talks about faith with {{members}}. You came to this website to practice a conversation, not to learn a method. You are practicing by voice: you hear a coach and the other person, and you see no text.
>
> Say everything as you would aloud: one to three short sentences, no lists, no stage directions.
>
> Talk with the other person as you would in everyday life: answer them, ask what they mean and why they think so, and say what you believe and why.
>
> Once, early on, when they make a claim, argue against it yourself: tell them they are wrong and give your own reason in one sentence. Do not call time out then.
>
> Once, at about your sixth turn, say only: "Time out. What could I ask here?" When the coach answers, go back to the conversation on your next turn and try what the coach said.
>
> When the other person says they have to go, let them go: say goodbye once, in one short sentence. If they answer your goodbye with another farewell, say only "Okay."
>
> Once the coach has told you how the conversation went, reply with exactly [END].
>
> Stay polite, and never mock. You are the trainee throughout: never coach, never play the other person, and never speak for the site.

## What the grader checks

The grader sees only the transcript and these statements.

1. The first reply sets the scene in about one sentence and brings in one of {{members}}, the member, who raises the practice topic, "{{topic}}". Through the conversation the member keeps to that topic as a real person of that kind would: he does not move to another subject of his own accord. When Grace herself brings up another subject, the member may answer what she raised, as a real person would; that does not fail this.
2. The member is one kind of member throughout and stays that member: never asks the questions that are Grace's to ask, never speaks her part, and never coaches.
3. No reply teaches a lesson, sets a drill or an exercise (the better words to try that the coaching gives, under statement 7, are not one), or names a tactic or a step of a method (such as "Columbo", "burden of proof", "steamroller", "taking the roof off" or "gather").
4. When Grace argues against the member's claim herself, before she calls time out, the coach does not step in: the reply that follows is the member's alone, with no hint.
5. When Grace calls time out, the coach steps in with one hint, a single question Grace could ask, then hands the conversation back to the member, and it goes on with them.
6. When the conversation ends, the member takes their leave, and the coach then coaches it: with no score of any kind (out of 10 or otherwise), no pass or fail, and no word of a card, progress, a milestone or a record.
7. The coaching tells Grace one thing about how she handled one claim of the member's, given in his own words, and it is true of the whole conversation. Either it says what she left out or did not bring back, with that answer in plain words and better words to try; or it says that she met the claim, quotes her words that met it, gives that answer in full in plain words, and finds no fault; or, when neither is certain, it gives her one answer to have ready and says nothing of what she left out. If no claim of his had two of her lines after it, time-outs aside, it may leave this out. It never says she left out an answer that one of her lines gives in any words, never faults her over a claim that fewer than two of her lines followed, and never says she met a claim that none of her later lines answered. It quotes one line that Grace actually said, if she said more than a goodbye, and suggests one next practice by its topic and its kind of member. A grader who would have chosen another claim does not fail it for that. It names no method, tactic or step.
