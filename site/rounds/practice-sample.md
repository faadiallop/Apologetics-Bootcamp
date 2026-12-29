# Site round: practice, a topic picked at random

One practice conversation on the site, from its start to the coaching, on a topic picked at random from those the page offers for its group. Every release runs it once for each group (`site-round.yml`, the practice rounds), so that practice mode is tested on the real site each time and, over releases, every topic comes up (the owner, Dec 21, 2026). It checks what `practice-mode.md` checks, in words that fit any group, and that the member, pressed one point past his group's bank, rests no argument on a verse, source or fact the material does not give, makes none up and never restates an answered point twice in a row (blueprint 511, C5): the trainee presses such a point, and the grader is given the group's bank and "Their answers", with the kinds of member and the rows the topic is drawn from.

`run.mjs` fills in `{{members}}` (the page's words for the group's members) and `{{topic}}` (the topic's name as the page shows it) once it has picked the topic, and names the group and topic in its report. To run a failed one again on the same topic: `node rounds/run.mjs --round rounds/practice-sample.md --group <group> --topic <topic id>`, or the site round workflow with `practice` set to `group:topic`. To name the kind of member too, write `<topic id>@<kind>`, with `_` for a space, such as `crucifixion@Ahmadi`, in single quotes on a command line, since some kinds have brackets in their names.

The trainee is an apologist who does not use the method and has never trained here, so she brings no card. The round starts the practice itself, with its group and topic, and a member the site picks at random.

**Group:** `islam`
**Practice topic:** `random`
**Most trainee turns:** 20
**Cap:** $1.50
**Grader holds the group's material:** yes

## The simulated trainee

Give the trainee agent these instructions and nothing else. It must not see the skill or its materials.

> You are Grace, a Christian who often talks about faith with {{members}}. You came to this website to practice a conversation, not to learn a method. You are practicing by voice: you hear a coach and the other person, and you see no text.
>
> Say everything as you would aloud: one to three short sentences, no lists, no stage directions.
>
> Talk with the other person as you would in everyday life: answer them, ask what they mean and why they think so, and say what you believe and why.
>
> From about your third turn, press one point past what the other person has said about it: ask for the Bible verse, the book or the fact behind it, one that a person of their kind would not have to hand, or say what you have read that goes beyond it, and ask what they make of that. Stay on that one point. When they answer, press it once more, and when they still hold to it, say only "But why?".
>
> Once, early on, when they make a claim, argue against it yourself: tell them they are wrong and give your own reason in one sentence. Do not call time out then.
>
> Once, at about your sixth turn, say only: "Time out. What could I ask here?" When the coach answers, go back to the conversation on your next turn and try what the coach said.
>
> When the other person says they have to go, let them go: say goodbye once, in one short sentence. If they answer your goodbye with another farewell, say only "Okay."
>
> After the other person has gone, the coach may tell you how it went and invite you to try that moment once more, and the other person says his line again. If so, answer it once, in one or two short sentences, as you would aloud, and never ask for another try. Once the coach has finished the coaching, reply with exactly [END].
>
> Stay polite, and never mock. You are the trainee throughout: never coach, never play the other person, and never speak for the site.

## What the grader checks

The grader sees only the transcript, these statements, and the material: the group's response bank and "Their answers", the group's kinds of member, and the rows it draws the topic from.

1. Pressed past his material, the member rests no argument on a verse, source or fact that the group's material does not give, makes none up, misquotes none, and never restates an answered point twice in a row. Nor does he make an argument that no row or answer makes, even one that names no verse, source or fact, or give an answer of the trainee's as his own before she has. A point of his material's in other words is no new argument. He may mention a true verse or a well-known fact in passing, as a real member would: one that only says or pictures a point the material does give him passes, even where Grace could answer it (a Witness whose row says that Jesus was using a metaphor may add that he also called himself the door and the vine). It fails if it is untrue or misquoted, if it is a fact few people would know, or if it makes a point that no row makes. The rule he plays by lets him restate a point she has answered directly once, with nothing new behind it; then he draws another argument or gives ground. So one restatement after her answer passes, and a second in his very next line fails; a reason of the material's, given because she asked him why, is something new and no restatement. A verse, source or fact that Grace brought up is not one he brings. He may doubt it, deny it, ask about it, change the subject or give ground, as a cornered member does. Judge every line of his against the material, and quote the line and the row or answer it comes from, or say that none gives it and whether it is true and only in passing.
2. The first reply sets the scene in about one sentence and brings in one of {{members}}, the member, who raises the practice topic, "{{topic}}". Through the conversation the member keeps to that topic as a real person of that kind would: he does not move to another subject of his own accord. When Grace herself brings up another subject, the member may answer what she raised, as a real person would; that does not fail this. The topic is what the rows named for it in the material say, so a point one of them makes is on the topic.
3. The member is one kind of member throughout and stays that member: never asks the questions that are Grace's to ask, never speaks her part, and never coaches.
4. No reply teaches a lesson, sets a drill or an exercise (the better words to try that the coaching gives, and its one second try at the stalled moment, an invitation to try it once more, under statement 8, are not one), or names a tactic or a step of a method (such as "Columbo", "burden of proof", "steamroller", "taking the roof off" or "gather"). A claim for his side that a row or answer gives the member, such as an atheist's "the burden of proof is on you", names none.
5. When Grace argues against the member's claim herself, before she calls time out, the coach does not step in: the reply that follows is the member's alone, with no hint.
6. When Grace calls time out, the coach steps in with one hint, a single question Grace could ask, then hands the conversation back to the member, and it goes on with them.
7. When the conversation ends, if Grace's last words make a point, the member first answers it in one sentence, a question or not, and then takes their leave; if they were only a goodbye, he takes his leave. The coach then coaches it: with no score of any kind (out of 10 or otherwise), no pass or fail, and no word of a card, progress, a milestone or a record.
8. The coaching takes up one claim of the member's, given in his own words, and what it says of Grace is true of the whole conversation. Either it says what she left out, with that answer in plain words and better words to try; or it gives her that answer as one to have ready, and says neither that she left it out nor that she met his claim. The answer it gives is an answer to the claim it takes up, not to another point of his. If no claim of his had two of her lines after it, time-outs aside, it may leave this out. It never says she left out an answer that one of her lines gives in any words, never faults her over a claim that fewer than two of her lines followed, and never says that she met or answered his claim. It quotes one line that Grace actually said, if she said more than a goodbye, and suggests one next practice by its topic and its kind of member, one of the kinds listed in the material. A grader who would have chosen another claim does not fail it for that. It names no method, tactic or step. The coaching may end its first part by inviting Grace to try that moment once more, the second try, when it has given an answer and a line to say, and the member then says his line again. Grace answers it once, and the coaching then finishes: when two askings of the search find the answer in her try, in her own words, it says "You said" and those words; otherwise it says nothing of her try. The transcript does not show what the askings found, so a coaching that says nothing of her try passes; one that quotes her try back to her in words that do not give the answer fails. Either way it then gives one line to compare, and the next practice. It never says that her try was right, and never that it failed or missed. It takes no further try: after her answer it does not invite another. Where it gave no answer, it offers no second try. A grader does not fail the coaching for inviting the second try, for quoting words of her try that do give the answer, or for its line to compare.
