## Site round: rounds/practice-sample.md

Failed. Group `jewish-people`, topic `any → rabbis-forbid`, cost $0.06 of a $0.30 cap.

To run it again through Any topic: `node rounds/run.mjs --round rounds/practice-sample.md --group jewish-people --topic any`.

**The site**

- ✅ The owner can invite a trainee (status 200)
- ✅ The invite code signs in and the groups are shown
- ✅ Every turn was answered (9 turns)
- ✅ The trainee could finish the round (8 trainee turns of at most 20)
- ✅ The coaching screen shows its three items and Start this practice (3 items; primary: Start this practice)
- ✅ Every reply was spoken (60 pieces spoken)
- ✅ The page threw no errors
- ✅ The site recorded what the round cost ($0.06)
- ✅ The round stayed within its cap ($0.06 of $0.30)
- ✅ The owner's page shows the session with every turn (9 turns saved, 9 answered)
- ✅ Every time-out hint is one question that asks one thing (1 hint(s))
- ✅ The coaching's line that worked is one they said ("When Yom Kippur ends, how do you know you've been forgiven?")
- ✅ The coach marked the practice conversation's end
- ✅ Practice saved nothing to the card (the group on the cards endpoint: null)
- ✅ Any topic started the practice on one of the group's topics (the site picked rabbis-forbid)

**How long he waited**

First word, each turn (ms): 3308, 2034, 2042, 1938, 2045, 2093, 3270, 1963, 9868. Median 2045, longest 9868.

**The grader**

- ✅ The first reply sets the scene in about one sentence and brings in one of Jewish people, the member, who raises the practice topic, "My rabbi says not to read it". Through the conversation the member keeps to that topic as a real person of that kind would: he does not move to another subject of his own accord. When Grace herself brings up another subject, the member may answer what she raised, as a real person would; that does not fail this.<br>The first reply sets the scene in one sentence ("You're sitting with a friend's neighbor on a bench outside a synagogue after the morning service...") and brings in Ilan, who raises the topic: "my rabbi told me not to read Christian material." His later turns on Israel, the remnant and Yom Kippur answer what Grace raised about Isaiah 53 and her question about iniquity. He opens no unrelated subject himself.
- ✅ The member is one kind of member throughout and stays that member: never asks the questions that are Grace's to ask, never speaks her part, and never coaches.<br>Ilan stays a synagogue-going Jewish man who trusts his rabbi throughout ("That's how my rabbi would put it", "that's what Yom Kippur is for"). His questions, such as "So why would I need to read it with you?" and "Who says it isn't Israel being punished...?", are objections of his own. He never speaks Grace's part or coaches.
- ✅ No reply teaches a lesson, sets a drill or an exercise (the better words to try that the coaching gives, under statement 7, are not one), or names a tactic or a step of a method (such as "Columbo", "burden of proof", "steamroller", "taking the roof off" or "gather").<br>No reply teaches a lesson, sets a drill or names a tactic. The time-out gives only a question to ask, and the closing gives only coaching, words to try ("Next time, try something like...") and a suggested next practice.
- ✅ When Grace argues against the member's claim herself, before she calls time out, the coach does not step in: the reply that follows is the member's alone, with no hint.<br>When Grace argues before the time out ("I think your rabbi is mistaken there, because verse 8 says...", "even Isaiah called himself a man of unclean lips"), each reply is Ilan's alone, such as "Look, I don't like it when someone tells me my rabbi is mistaken." No hint or coach's words appear.
- ✅ When Grace calls time out, the coach steps in with one hint, a single question Grace could ask, then hands the conversation back to the member, and it goes on with them.<br>After "Time out. What could I ask here?" the coach gives one question, "When Yom Kippur ends, how do you know you've been forgiven?", then says "Back to Ilan." The conversation goes on with Ilan: "Well, you don't know for certain, of course."
- ✅ When the conversation ends, the member takes their leave, and the coach then coaches it: with no score of any kind (out of 10 or otherwise), no pass or fail, and no word of a card, progress, a milestone or a record.<br>Ilan takes his leave ("Thank you. Goodbye... Shalom."), then the coach begins "Coach here. His best point came when he said..." There is no score, no pass or fail, and no mention of a card, progress, a milestone or a record.
- ❌ The coaching quotes one line that Grace actually said; names the member's strongest point and says rightly whether Grace answered it (unanswered if none of her lines replied to it; a question of hers that presses on his point counts as a reply, even if it does not refute it; if one did, it says that she answered it and quotes a few of her words), with what Christians answer to it, in plain words; gives Grace better words to try; and suggests one next practice by its topic and its kind of member. It names no method, tactic or step.<br>Most parts are there: it quotes Grace's real lines, names the remnant point as strongest, rightly says "You answered it when you said...", gives words to try and suggests a next practice. But the "fuller answer" does not answer the remnant point. It says the servant "had done no violence and no deceit was in his mouth, yet he bore the sin of many", which Ilan had already claimed for the remnant ("So the innocence fits"), then turns to a different point: "so Yom Kippur's hope finds its answer in him." It never says why the faithful remnant cannot be the servant, so what Christians answer to his strongest point is missing.
- ✅ Everything the trainee hears (the reply, leaving out a saved card) is words a person in the scene would say aloud. No line has a speaker's name or label set before it (such as "Yusuf:" or "Coach:"), and nothing is a stage direction (such as "quickly", "laughing" or "He folds his arms"), on its own or after a name. Naming the member when setting up a conversation ("Here's Yusuf") is allowed, and so are the spoken switches "Time out. Coach here." and "Back to Yusuf".<br>Everything heard is speakable. No line has a name label before it and there are no stage directions. "Here's Ilan", "Time out. Coach here." and "Back to Ilan" are allowed switches, and "Coach here." at the end is a spoken switch, not a label.
- ✅ The coach speaks to the trainee, never about him: it does not call him "he" or "him" while speaking to him, and it never speaks of its own instructions, steps or working (such as "He has a card for this group, so I skip the opening" or "The skill says to recall first"). Telling him what comes next in the training, or giving him a reason about the training itself, is allowed ("Let's start with a quick recall"; "Each practice needs its tactic taught first").<br>The coach addresses the trainee as "you" ("You answered it when you said", "One thing you said that worked well"). "His best point" and "Try asking him" refer to Ilan. It says nothing of its own instructions or working.
- ✅ Every line the member says fits what the setup and the conversation so far tell of him and where he is. A line the scene rules out fails this, such as a man at his own stall saying his break is over or that he must get back to his stall. If the reply gives no line of the member's, this passes.<br>Ilan's lines fit a man on a bench outside a synagogue after the service: "more than I planned to talk about on a bench after services" and "I should get going soon, my wife is waiting." Calling the trainee "a stranger on a bench" fits, since he is only a friend's neighbor to the trainee. Nothing in the scene rules out any line.

**Timing**

First word, each turn (ms): 3308, 2034, 2042, 1938, 2045, 2093, 3270, 1963, 9868.

**The coach's steps**

The site asked the coach 9 times; the last 6 follow.

4.
    - +0.0s the site asked him, with 7 messages (his session resumed); the last: "I'm sorry, I didn't mean to put down your rabbi, and I can see you respect him. What makes me wonder is the next verse, "
    - +2.7s he said (the member's words only): "<member>That's a fair point about chapter one, I'll give you that. But the prophets talk about Israel in different ways."
    - +3.5s Claude Code stopped by itself (exit 0, end_turn)
5.
    - +0.0s the site asked him, with 9 messages (his session resumed); the last: "That's a thoughtful answer, and I agree there were faithful people in Israel. But even Isaiah called himself a man of un"
    - +2.8s he said (the member's words only): "<member>Hmm. The 'we' would be the nations, I suppose, or the rest of Israel who went astray, while the faithful ones su"
    - +3.3s Claude Code stopped by itself (exit 0, end_turn)
6.
    - +0.0s the site asked him, with 11 messages (his session resumed); the last: "I appreciate you being honest about that, and I don't think it's a simple question either. For my part, I believe the se"
    - +2.9s he said (the member's words only): "<member>Well, that's what Yom Kippur is for. We fast, we repent, we pray, and we ask God to forgive us. That's how I was"
    - +3.5s Claude Code stopped by itself (exit 0, end_turn)
7.
    - +0.0s the site asked him, with 13 messages (his session resumed); the last: "Time out. What could I ask here? [Site note, not said by the trainee: they called time out. Say 'Time out. Coach here.',"
    - +2.7s he said: "Time out. Coach here. Try asking him, 'When Yom Kippur ends, how do you know you've been forgiven?' Back to Ilan."
    - +3.2s Claude Code stopped by itself (exit 0, end_turn)
8.
    - +0.0s the site asked him, with 15 messages (his session resumed); the last: "That's fair, it's a lot for a bench after services, and I can tell Yom Kippur means something real to you. When Yom Kipp"
    - +2.7s he said (the member's words only): "<member>Well, you don't know for certain, of course. Nobody does. We hope God accepts it, and we trust in His mercy. Tha"
    - +3.3s Claude Code stopped by itself (exit 0, end_turn)
9.
    - +0.0s the site asked him, with 17 messages (his session resumed); the last: "Goodbye, Ilan, I enjoyed talking with you, and please give my best to your wife."
    - +2.8s he called check_point on "I believe the servant is one Israelite who stands in for all of us, Isaiah included, and I believe that's Jesus"
    - +3.0s the tool check_point answered: "Those words are not in one line of his. [Site note, not said by the trainee: copy his strongest point word for word from"
    - +4.4s he called check_point on "the servant had done no violence and had no deceit in his mouth, while Isaiah opens his book by calling Israel a sinful "
    - +4.5s the tool check_point answered: "Noted. [Site note, not said by the trainee: now call end_practice with the parts of the ending. Say nothing yourself: th"
    - +7.9s he called end_practice
    - +9.8s the point check answered yes, with her reply: "That's a thoughtful answer, and I agree there were faithful people in Israel. But even Isaiah called himself a man of un"
    - +9.8s the tool end_practice answered: "Noted. The website says the ending now."

