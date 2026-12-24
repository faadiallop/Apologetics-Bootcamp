# The website

A Cloudflare Worker that runs the boot camp skill, by voice only, for the owner and the people he invites, and keeps the cost within a fixed budget.

## How a turn is answered

The Worker holds the Anthropic key. The browser never sees it. For each message it:

1. checks who is asking (the owner's token, or an invite code that still stands), the pause switch, that person's spending limits and his sittings (an invited person's; the owner has neither), before anything is spent;
2. asks the **coach**: one model (Sonnet), with the whole skill, the group's materials and the whole session so far. He answers every turn. He teaches, plays the member in a practice conversation, pauses with a hint, coaches the round and saves the card, as the skill has one coach do, and as it runs in Claude's own app. No other model speaks, so nothing is handed from one to another;
3. sends the reply to the page as it is written, so the page speaks the first sentence while the rest is on its way (see below);
4. records what each call cost, from the token counts the API reports, and saves the session and the trainee's card.

**The reply is streamed.** A turn that begins is answered as a stream of events (`text/event-stream`). Each `say` event carries the next words of the reply; the page speaks each sentence as soon as it is whole. One `end` event closes the stream, with the whole reply, the session and the cost, or with the error and its `status`. A turn refused before anything is spent (not signed in, a limit reached, training paused) is still answered whole, as JSON with its status.

**Where a practice conversation begins and ends** is marked by the coach with two tools (`start_round`, with the drill, and `end_round`), for the log, the live screen and what the site tells the coach of a start: the reply's `end` event carries `in_round`, `round` and `drill`. `end_round` says how the round ended, from six endings the tool defines (`ENDINGS` in `src/anthropic.ts`), one of them a round whose turns ran out. Who speaks never turns on the mark, so a coach who forgets it still carries the conversation. The saved conversation holds only what was spoken, not the coach's tool calls, so with the trainee's first words after an opening the site tells the coach that the start is marked. If he marks it again all the same before saying a word, he is told not to say a second time an opening already said. In [Practice](#practice) the opening itself counts as the start, marked or not.

**His card** is saved with four tools: `save_card` for the written card, and three that save its fields, each only when its part changed: `save_progress`, `save_round` and `save_milestones` (see [His progress](#his-progress)). After a save, the site gives the card back to him with the trainee's next line, as it now stands, since only his spoken words are otherwise kept; a card cut off part-way is not saved, and he is told to save it again.

The skill's files are bundled in when the Worker is built (`src/materials.ts`), so a change to the skill reaches the site at the next deploy. Each release deploys the site from `main` by itself (`.github/workflows/release.yml`), once the `release` environment holds a Cloudflare token; a deploy by hand, as below, still works. A group's fixed pieces are included only once its file is marked approved.

## The coach's voice

The coach speaks with one of two kinds of voice, both free of charge: the new voice on a device that has it, and everywhere else a voice the trainee's own browser gives. A browser that has no voice to give can't train: Android's WebView has none, so DuckDuckGo on Android and the browsers inside other apps can't. There the page says so on a screen of its own, with a button that copies the page's address, and names three browsers that can: Chrome, Edge or Samsung Internet on Android, and Chrome, Edge or Safari elsewhere.

**The browser's voice.** The page picks the best one the browser has (`pickVoice` in `public/index.html`): Edge's natural voices first, which Edge has on every system; then Premium or Enhanced voices, which a Mac's owner can download in its settings; then Chrome's Google voices; then the system's default. The Mac's joke voices are never chosen. By several reports, an iPhone gives a web page only its plain built-in voices, whatever its owner has downloaded. The site sends the words to no speech service, though a browser's own online voice, such as Edge's, may send them to its maker.

**The new voice** (blueprint #537) is Phonon 31M, from Gradium, a model that speaks English. It runs on the trainee's own device, on its graphics chip (WebGPU), so it needs no account and has no allowance, and **it sends the coach's words to no one**. The coach is Preston, a member who is a woman Hadley, and one who is a man Miles. What a device downloads, only when the trainee taps Download:

- the program, served by this site, copied from the `phonon-tts` package by `scripts/fetch-rules.mjs`;
- the model and the voice files, 67 MB, from Hugging Face (`gradium/phonon-31m-en` and `gradium/phonon-voices`), each at a fixed commit. Hugging Face sees that the device asked for them, and nothing said in training.

The browser keeps the files, so later openings fetch none of the model or voices. An iPhone may throw them away after a week of using Safari without opening this site; the site then offers them again. On an iPhone it needs iOS 26 or later.

**Who is offered it.** Until the owner says so, only a browser that has opened the trial link. His page has a button that offers it to everyone, or takes it back, with no release; it is kept in the site's `settings` table. A trainee's page follows the next time it opens. Taken back, a browser that never opened the trial link speaks in its own voice again, and keeps what it downloaded in case the voice is offered again. Offered to everyone, it is still not offered to a browser with a natural voice of its own.

**To try it** before then, open the site once with `?voice=new` after its address, tap Download, wait until the line goes, and train. **To turn it off**, tap "Use this device's own voice" at the foot of home, which removes the files. Once the files are stored, the page makes two sentences in silence and times the second; a device that can't make speech twice as fast as it is spoken keeps the browser's voice. It also speaks in the browser's voice until the files are stored and tried.

**Which voice speaks** is settled at the tap that starts a sitting and holds for it: a voice that arrives on the device meanwhile speaks from the next. The page starts loading the new voice as it opens; a sitting started sooner waits up to thirty seconds for it. A new voice that won't start, reports an error, or gives no sound for five seconds with a sentence still to say (not counting time the page is hidden or its sound interrupted) leaves the rest of the sitting to the browser's voice, and is loaded afresh before the next; home says so when it won't start. If the page died while the voice was loading or speaking, that browser uses its own voice until the trainee taps Try again on home or a newer version ships. A second tab opened while the first is loading or speaking is taken for that too.

**On an iPhone or iPad** the tap that starts a sitting in the new voice also opens the microphone, sets the audio session so the voice is heard with the phone on silent, and leaves the browser's speech alone, since it can silence the page's sound and mute the microphone. A page that has spoken in the browser's voice keeps it until loaded afresh (home offers "Use them now"). There the browser's voice needs a tap, so when the new voice fails the screen says it stopped, and Again (Replay on the coaching screen) says the reply over.

Each sentence is made as soon as it is whole and the one before it is made, and heard from its first piece of sound. The live screen names a speaker when his voice sounds. The voice takes some seconds to start, so the page starts it as it opens; a reply that arrives before then waits for it, and the screen says the voice is getting ready. Leaving the page can cut a sentence off; the page says it again on return. It has been tried in Chromium, not yet on an iPhone or an Android phone.

The member of a practice conversation speaks in a voice of his own, so the trainee hears who is speaking without a name or cue said aloud. The coach puts the member's words between `<member>` and `</member>` (`prompts/coach-on-the-site.md`); the page drops the marks and speaks those words as Hadley for a woman and Miles for a man, or, in the browser's voice, on Edge as Ava for a woman and Brian for a man where Edge lists them (the coach there is Andrew), and elsewhere with the best voice left once the coach's speaker is set aside, or, on a browser with one voice, with the coach's voice pitched lower. The setup says which he meets: from the last sentence before "Here's" that starts "You're" or "You are", its first word for a man or a woman; without either, a man. It holds until the next setup. Nothing else reads the marks: the session keeps them as the coach wrote them, and a site round's transcript shows each voice on its own line (`rounds/heard.mjs`).

## The live screen

While training, the screen shows who has the floor (the member, the coach, or the trainee), and the voice bars move with whoever speaks; they are a picture only. Its buttons:

| Button | What it does |
| --- | --- |
| Mute, Unmute | On his turn, once he has said something, Mute ends the turn: what he said is sent ("Sending what you said…") and answered. Before he has said anything it only turns the microphone off, and the headline says "Mic off". While the coach or the member speaks, they speak on. Either way the microphone stays off until he unmutes. With streamed hearing, after a minute in which he says nothing, the page mutes the microphone itself, and one tap on Unmute listens again. |
| Time out | Shown while a round runs. Stops whoever is speaking and sends "Time out." as his turn, as if he had said it. |
| Again | The same button as Time out, shown while the coach has the floor. Says the coach's last reply again from memory, with no new call. |
| Back to (the member) | Shown during a time out. Stops the coach's words and listens for his next turn, sending nothing. |
| Progress | Opens his progress over the live screen (beside it on a wide screen), without touching the session. |
| End | Stops at once. After a round the coach coached in this sitting, it shows that round's scores once they are saved; otherwise home, with "You ended the training". |

The page knows a round has begun at the first `<member>` mark of a reply, and takes the member's name from the setup ("Here's" and her name) and the scene from its first sentence. Only "Your turn: speak now", "Sending what you said…", "Mic off…", "Coach is speaking", "Getting the coach's voice ready…", "The coach's voice stopped" and errors are announced to a screen reader, so nothing talks over the voices.

If the coach is cut short while his reply is still being written, the screen shows "Thinking…" until it is whole, and then he listens: the turn has to be saved before the next one is sent.

## How the trainee is heard

The page hears him itself; the browser's own speech recognition is not used. It misheard words a trainee needs ("Injil" came out as "angel"), and it stopped at his first short pause.

1. **A voice detector in the page** (Silero VAD, loaded from jsDelivr at a fixed version) marks where his speech starts and stops. Nothing leaves the device while he is silent or while the coach speaks.
2. **Each piece he says, up to a pause of 0.6 seconds, is sent to `/api/listen`** as sound. After the same checks as a turn, two models on Workers AI hear it at once (`src/listen.ts`): Whisper writes down his words, helped by a short list of words it would otherwise misspell (`KEY_TERMS` in `src/stream.ts`, the same list Flux gets), and Smart Turn judges from his voice whether he has finished.
3. **His answer is sent as a turn** when Smart Turn says he has finished, or when he has been quiet for two seconds, whichever comes first (`MORE_MS` in `public/index.html`). If he starts speaking again first, the page waits for him. So a breath mid-answer does not send half of it.

Measured on Workers AI in November 2026, a piece takes about two seconds to hear (1.1 to 2.7 over six tries), so his answer goes about two and a half seconds after he stops. Each piece heard is logged with its length, the number of words, Smart Turn's verdict and how long each model took; never what he said.

**What it costs.** Hearing is priced by the minute of sound: $0.00085 at list price for both models, about a twentieth of a cent. Workers AI's free daily allowance (10,000 "neurons") covers two to three and a half hours of it a day (Cloudflare's pages give Smart Turn's price two ways, about sixty times apart). Each piece is still written down at list price as a `listen` row and counts against the same limits as a turn, so the limits err on the side of stopping early.

**Streamed hearing, the site's way now (`HEARING` in `wrangler.jsonc`).** Set to `"flux"`, the page streams his voice to `/api/listen-stream` (a WebSocket) while the coach listens, and Deepgram Flux on Workers AI writes his words down as he speaks and says when he has finished (`src/stream.ts`). So when he stops there is no piece left to hear and no separate guess at whether he has finished. It waits for an end-of-turn confidence of 0.9, and ends the turn 2 seconds after his last word when it is never that sure. It is given the same key terms as Whisper, as a list: one string carries one term, and a list carries them all. Tried on Dec 15, 2026 through the Workers AI binding on one spoken clip: with "Injil" alone, "Tawrat" came out as "tall rat," and with the list it came out right; "Injil" itself came out wrong either way, so the coach is told not to coach on a garbled word (`prompts/coach-on-the-site.md`). The page opens the connection with the session's id as soon as the reply's `end` event names it, so the first hearing of a new session is counted in it. It costs $0.0077 a minute of listening, silence included, about $0.46 an hour, written down as `listen` rows like Whisper's. Timed against Whisper on Dec 1, 2026 on six recorded answers, three rounds each (`scripts/time-hearing.mjs`): his answer went a median of about 1.7 seconds after his last word, against 2.6 with Whisper, and neither cut off an answer at a one-second pause. When connecting to the model took 1.5 to 3.5 seconds instead of the usual 0.2 to 0.7, a short answer waited longer (up to 8 seconds). So the page opens the connection ahead, as the coach begins his last sentence, and hands it to the listener when he stops. The model closes a connection that hears nothing for about five seconds, so if the coach is still speaking after 3 seconds the page sends silence to keep it open (billed like speech); one nobody takes within 30 seconds is closed. Timed the same day on two clips with a 3-second connection forced: 4.0 seconds after the last word when opened as the coach listens, against 1.5 to 1.7 opened ahead; with no slow connection, twelve answers each way waited the same (a median of 1.68 seconds). The owner trained a session on it the same day: the model decided he had finished 0.24 to 1.6 seconds after his last word, no answer was cut off, and the site uses it since (`"flux"`). **On the Workers Free plan it lasts about 14 minutes a day.** Workers AI prices it at about 700 "neurons" a minute (its $0.0077 at $0.011 per 1,000), and the account has 10,000 free a day, shared by the live site, local copies and tests. Past them every Workers AI call fails until 00:00 UTC, Whisper's included, and the site's own limits do not stop it first. On Workers Paid, use past the free 10,000 is billed instead.

**A microphone the browser has muted is opened again.** With streamed hearing the page holds the microphone open from turn to turn. On iOS 27.0 to 27.2, and the second 27.3 beta, once the browser's voice has spoken, a microphone a page holds open goes dead until the page lets it go and asks again ([WebKit bug 218815](https://bugs.webkit.org/show_bug.cgi?id=218815)), so the coach would hear nothing more. So when the browser says the microphone is muted, at the start of his turn or during it, the page lets that one go and asks for it again, with no tap, keeping the rest of its sound path open, since an iPhone may not let it open that again without one. **It is opened again during a long turn of the coach's too**, because Safari puts up a box when a page asks for the microphone more than a minute after it was last live, and at his turn that box would stop him being heard with no tap. So from the coach's first word until his turn, whether or not he has tapped Mute, the page opens a muted microphone again in a pause between two parts of what is said or while nothing is being spoken: before a part, if by the end of the longest it may run the muting would be more than 55 seconds old, and in a wait for a reply once it is 50 seconds old. It never asks while a part is being spoken or another asking is unanswered; the next part waits for the microphone, two seconds at most. Each time a new one is open, the page tells its sound path to carry on. Once 55 seconds have gone by since the muting (or since the page was hidden, if that came first), the time the phone sleeps counted, it leaves the asking to his turn, so that the box never comes up over the coach.

**When it may ask more than once in a turn.** An asking that fails is made once more half a second later, since headphones may still be changing over; the second is dropped if a part is already being spoken or the turn it was for is over. If that fails too, or the microphone brought is muted, the page asks no more before his turn. In his turn it asks at most once (with that second try), and once more when he taps Unmute, so that a microphone switched off elsewhere, as on a headset, doesn't set it asking over and over. It may also ask afresh each time the voice has spoken, so that he is heard after being asked to say his words again. It doesn't ask while the page is hidden, and looks again when the page is shown. If asking fails, as it may during a phone call, his turn stands and the training goes on. It was tried with a stand-in microphone, not yet on an iPhone.

**When he ends his turn with Mute** (the owner's ask, Dec 23, 2026), the page sends the last quarter second of sound, still on its way from the microphone, and then says he has finished. The site gives the model 2.4 seconds of silence at once, so that it ends the turn itself with his last word written down; if it does not, his words go as they stand two seconds after they last changed (a model just connected gets five seconds for its first words). That silence costs about $0.0003 a time. It was tried with a stand-in for the model, not yet with Flux itself. The page cannot tell his voice from a passer-by's: words picked up from someone near him before he mutes are sent as his.

## When training ends

The coach never ends a training on its own; it goes on, round after round, until its sitting closes (see [Sittings](#sittings)) or one of these stops it:

| What stops it | What the trainee sees | Can he carry on? |
| --- | --- | --- |
| He taps End, at the top right | "You ended the training" | Yes, at once |
| His sitting closes | "This sitting is done", on the live screen, with a button home | Yes, as his next sitting, if one is left |
| His sittings for the day or the month are used | "Today's two sittings are used" (or "This month's sittings are used"), with the local time they open | No, until they open |
| His dollar backstop for the day or the month is used up | "Today's (or this month's) allowance is used up", with the local time it renews | No, until it renews |
| The site's budget for the day or the month is used up | "Training is closed for today (or this month)", with when it opens | No, until it opens |
| The owner pauses training | "Training is paused" | No, until the owner resumes it |
| The owner revokes his invite | The sign-in screen, with "Your invite code is no longer accepted" | No, unless the owner restores it or gives him a new code |
| He speaks on a page left open while he trained further on another device | "You've trained since then somewhere else" | Yes, at once, from his newest session |
| The session was cleared after its days idle, when the site clears conversations | "That session has ended" | Yes, as a new session |
| More than six messages in a minute | "That was too fast for the site" | Yes, after a minute |
| Anthropic's service is overloaded | "The coach is busy" | Yes, after a moment |
| The coach can't answer for any other reason: the site's Anthropic account has no credit or has reached its spending limit, Anthropic refused the site's key or what it sent, or the site itself failed | "The coach can't answer right now" | Once it is put right |
| The microphone is blocked, or fails | "The microphone is blocked" or "The coach couldn't hear you" | Yes, once it works |
| The page can't reach the site while it listens, three times running | "The site couldn't be reached" | Yes, once his connection works |

The coach says the reason aloud, and home comes back with it in a banner at the top. When the coach himself could not answer (the busy and can't-answer rows), nothing is said aloud: said in his voice, it would pass for his own words (the owner, Dec 23, 2026). The banner alone says it, with no code, and a screen reader announces it. The owner's page gives him the real reason, with Anthropic's own message and what to do, until the coach has answered someone again (`src/coach-down.ts`). When he can't carry on until a set time, his progress stays open, and only the start buttons lock, each saying when it opens ("Continue training · opens at 7:00 PM", "Start practice · opens at 7:00 PM"); with no sittings left, home says so even before a start is refused, from the status endpoint. Home shows how many sittings he has left today ("1 of 2 sittings left today"), or this month's when fewer are left; the owner has none, so his are not shown.

When he picks the same group again, he carries on in the same session: the page asks the site whether that session still stands (`GET /api/session`), and if it does, sends the coach a turn that has no words of his, marked `resume` (`resumeTurn` in `src/engine.ts`), and the coach carries on from where he left off: one short sentence to bring him back, then the step he was on, with no welcome, recall or recap. A practice conversation that was running is over, and he starts a new one for the same drill. The coach's last words are not said again. If the site no longer has it, nothing of it is said and a new session starts at once. The same holds after a reload or on another day. The page sends the trainee's time zone with each turn, and "a later day" is a later day in his own time: then the coach first gives a short spoken review (two or three recall questions, one a turn, chiefly on what the key passages say) before the step he was on, and is told today's date, for his card. After a round, "Same drill again" picks the session up the same way, marked `again`, and the coach sets up a new round for the same drill, with no review. The page keeps each group's session on that device for that sign-in. A device left for a few days can keep one he has trained past since on another; going on in it would take him back to drills he has cleared, and save over his place. So the site answers `GET /api/session` with his newest session for the group (`newerTraining` in `src/index.ts`), the page goes on in that one, and what he says to an older one is refused. A new session starts when this device keeps none for the group, or when the one it keeps was cleared. It begins from his newest card, so rounds he finished carry over.

## Home

Home has two sides, Training and Practice, with the same list of groups. On a screen narrower than 1024 pixels, a bar at the bottom switches between them on every home screen, and both show the sittings left at the top (blueprint #344; the picked design is `site/prototypes/practice-mode/e.html` on the branch `mason/prototypes-344`). From 600 to 1023 pixels wide this phone layout is centered, no wider than 640 pixels.

- **Training** leads with the next-up card and Continue training, and each group opens its path, as before.
- **Practice** says to tap a group to pick a topic and start. The groups are one list, each row its name and topic count; from eight groups a Find a group box filters it, and says when nothing matches. A group opens a page of its own (`#practice/<group>`), with "Any topic (surprise me)", chosen, and its topics as radio choices; Start practice is held at the foot of the screen, naming the group and topic it will start, and Home goes back to the list with that group focused (the picked design is version A of `site/prototypes/practice-growth/` on the branch `mason/prototypes-358`).
- **The side in use** is marked three ways in the bar: `aria-current="page"`, bold accent-colored text, and a short line under it.
- **The side last used is kept on the device** (`home-side` in its storage). With none kept, home opens on a welcome that asks once, "Learn the method" or "Just practice", with no bar; the choice opens home on that side.

On a screen 1024 pixels wide or more, home has its own layout (blueprint #349; the picked design is `site/prototypes/practice-mode/desk.html?v=rail` on the branch `mason/prototypes-349`):

- **A side menu** down the left takes the bar's place: a rounded panel with Training and Practice as pill-shaped items, the side in use marked by `aria-current="page"`, bold text and a soft accent fill, and the day's sittings at its foot.
- **The chosen group sits beside the list.** On Practice it shows the group's topics and Start practice; the pane stays in view beside a long list, its topics scroll inside it, and Start practice stays at its foot, naming the choice. A group's address (`#practice/<group>`) opens it here. On Training it shows the group's path, its next session, Continue training (or Start training) and the counts of tactics cleared and members passed; each training row shows its stage bar.
- **A group's path, milestones, tactic board and last round** open in that same space, with a link back to the path. Their addresses are the same as on a phone, so links and the back button work.
- **The welcome** shows its two choices side by side, and says to switch from the menu on the left.

## His progress

The trainee sees his progress for each group: home lists the groups with each one's stage and what he is working on; a group opens its path (its stages, its lessons or tactics, and what comes next), and from there the tactic board and the milestones; after a round, its scores. The build handoff that set these out is the "Build handoff: start here" page of the design canvas (https://claude.ai/artifact/2LXRRMopCwvcznGNwHcS7S).

All of it comes from his card. Beside the written card, the coach saves its fields (`src/card.ts`): his stage, each lesson's and tactic's passes, his hard tactics, where he stopped, the last round's scores, the milestones and the rest. Each save sends only the part that changed; the site merges it into the group's newest fields (tactics and lessons by id), checks the whole against the schema, and keeps it in the card's `fields` column. Fields that fail the check are not kept, and the coach is told what was wrong and to save them again. A group's first save merges onto a fresh card for that group, so it need send only what it knows. `GET /api/cards` gives the page each group's newest fields, when its card was saved, and when he last trained in it; never the written card.

**Starting a group again.** A group he has begun has a link under its path, "Reset this group's progress". It opens a screen that says what will be erased and asks him to type RESET; only then does the Reset button open. The page then asks the site to forget the group (`DELETE /api/cards/<group>`): his cards for it and his sessions in it are removed, with what was said in them, and the page drops the session it kept for that group on his device. He lands on the group's path, now not started, and his next session there begins as a first one. His other groups are not touched. What those sessions cost stays in the usage record, so no allowance comes back. It cannot be undone, and the owner's page no longer lists those sessions. The screens are the design canvas "Reset progress button mockups" (https://claude.ai/artifact/FrkZqoRpqhoMNP54Qkp9Xn).

The tools are strict, so the API holds the coach to the schema, except `save_milestones`: the API compiles all of a request's strict tools into one grammar, and with all three field tools strict it was refused as too large (Dec 9, 2026). The site checks every save the same way regardless. `test/card.test.ts` keeps the tools within the API's limits; making another tool strict needs a call to the API first.

A database made before the fields needs the column once: `wrangler.cmd d1 execute bootcamp-site --remote --file=add-card-fields.sql`. The live database has it since Dec 9, 2026.

## Sittings

Each invited person's use is counted in sittings (blueprint #344): 2 a day and 30 a month, counted when a sitting starts, on the same UTC day and month as the dollar limits (`src/sittings.ts`). A training sitting is a stretch of one session's turns:

- **It closes at the end of a part** (a lesson passed or a tactic cleared, as the card's save shows) once it has had 20 of his turns or cost $0.45. A part that ends sooner, as a beginner's short lessons do, leaves the sitting open, and the coach goes on to the next part in it.
- **It aims at 40 of his turns, $0.90 and 25 minutes of listening.** When it reaches one with nothing under way, that turn's reply is its last. With a lesson or a round under way, it may run up to 5 more turns to finish it, and closes when that ends, under a ceiling of 45 turns and $1.00, where one closing reply ends it.
- **It closes after an hour idle,** when the coach's materials would be read afresh anyway; the next turn starts a new sitting.
- **Only his own words count as his turns:** a resume or a "same drill again" turn does not, though one after a sitting closed or after an hour idle starts a new one. Its cost counts the coach and the hearing.

The coach is told of each in a site note (`src/engine.ts`): to bring the round to its close from his 35th turn or past four fifths of the cost or the listening, to end with the part in hand once the sitting has run long enough, and that a reply is the sitting's last. A reply that closes a sitting carries `sitting_closed`; the page stops listening and shows "This sitting is done" with a button home. The site then refuses further turns in that session, and the listening routes refuse it, charging nothing, until a turn is marked `new_sitting`, which the page sends only from a tap on Start or Continue. Each reply carries `sittings_left`, and the status endpoint reports them too; during the day's last sitting, the live screen's chip says "Last sitting today". The owner has no sittings.

A practice conversation is one sitting (see [Practice](#practice)), with caps of its own: it aims at 20 of his turns, $0.60 and 12 minutes of listening, is told to wind down from his 15th turn or past four fifths of its cost or listening, may run on until the member has left and the coaching is given, and has a ceiling of 25 turns and $0.70. It closes when the conversation ends.

The sittings are kept in their own table, which the Worker makes on first use (`CREATE TABLE IF NOT EXISTS`), so a release needs no database step; `schema.sql` makes it for a new database. A session's mode (training or practice) is kept in its saved state.

## Practice

Anyone signed in can hold a practice conversation with a member of a group, whether or not they have trained: no method, no drills, no score, and nothing saved to the card (blueprint #344). It runs on the same path as a training turn, in a mode of its own:

- **The start** names the group and one of its practice topics, or any, and may name a kind of member: `POST /api/turn` with `practice: { topic, member }` and no session. The site picks what is left open at random, refuses a topic or a member not of that group, and starts a sitting. The topics are kept in one list (`PRACTICE_TOPICS` in `src/practice.ts`), each tied to the rows of the group's response bank it draws on, and a test fails a topic whose rows are not there; the kinds of member are the group's personas in `sops/20-response-bank.md`. Only topics the recorded material covers are offered; gathering material for more is later work.
- **The coach** is given its own short instructions (`prompts/practice-on-the-site.md`), the owner's rules, the response bank with its rules for playing a member, and the group's bank and its SOP's "Their answers" section, in two files: what the member says, and the trainee's replies, which are for the coaching (`practiceMaterials` in `src/materials.ts`); not the skill, the methodology or the training plans. It sets the scene, plays the member, and steps in only when he calls time out. In the turn that ends the conversation it says nothing itself: it hands the website one claim of the member's (`check_point`), copied from one line of his, with the row of the response bank that answers it, that answer in plain words, and better words to try; and then the rest (`end_practice`). It never says whether they gave the answer. The website checks each part in code (`src/ending-parts.mjs`): the claim must be his own words, the row must be in the bank, and at least two of their turns must follow the claim, so that no one is faulted for a line they had no turn to answer. The line that worked must be theirs, and not from their first turn after a time-out, where the words are the coach's own hint. Both speakers are quoted in whole sentences, so that no quote is cut to say something else. A part that fails is sent back once; a claim that fails twice is left out. Two small checks (`src/point-check.ts`, Haiku) follow, each asked twice at once. The first asks whether the coach's answer is one to the words he quoted (for a bank row, whether those words make the claim its member makes): when both askings say no, it goes back once for another, and then the ending goes out without an answer. The second looks in the whole conversation for a line of theirs that gives the answer. Only its "none" is trusted: when both askings find no such line, they are told what they left out; otherwise they hear the answer as one to have ready, and nothing is said of whether they gave it. In two tests of 40 questions it never said "none" of an answer they gave, but it credited them with some they did not (`rounds/point-check-runs.json`), so it is never used to say that they met a claim. The website says the whole ending itself (`src/ending.ts`): in the member's voice, his answer to their last words when they asked him something, and one of three plain goodbyes; then the coaching, as plain spoken sentences.
- **Its tools** are its own start and end marks (`start_practice`, `end_practice`) `answer_last_words` and `check_point`, so the card's list of drills does not change. `answer_last_words` is the first part of the ending: the member's answer to the trainee's last words, which the website says with his goodbye as soon as it takes it. When their last words are phrases of parting and nothing else, the website says his goodbye itself before it asks the coach anything (`partsFromHim` in `src/ending-parts.mjs`). Each part goes back to the coach at most once, with all its faults named together (a claim once more when its answer is to another claim), and whatever is sent back, the website says the goodbye and the coaching made of the parts it took. The end mark carries the rest: the line that worked and the next practice's topic and member, which the reply's `practice_end` gives the page with the words to try, when the coaching gave any; a next practice not among the group's topics and members is left out. No tool saves the card, and one the turn did not offer does nothing.
- **Its session** has an id that begins `practice-`, so the cards endpoint leaves it out of a group's last turn even after its words are cleared, and the page keeps it under its own key, so Continue never resumes it.
- **The live screen** after the coaching shows whether the coach is speaking, with Stop and Replay, then what worked, what to try saying, and the next practice, with "Start this practice", which starts it as a new sitting and is locked when none is left, and last a "See the training" link, which opens home on Training. Home's Practice side starts one (see [Home](#home)); the topics it offers come from the same list, in the status endpoint's `practice_topics`.

## Limits

Set in `wrangler.jsonc` under `vars`, in US dollars. Each person's limits are a backstop under his sittings, set at two and thirty sittings at their $1.00 ceiling. The site's own budget was raised on Dec 23, 2026, so that as many testers as possible can train: its daily limit lets ten invited trainees each finish both of the day's sittings, at the cost of a session worked out below. Thirteen days that full would spend four fifths of its monthly limit, so in a busy month the monthly limit is the one that holds. The coach's calls on the live site (Nov 27 to 30, 2026) put a whole session at about $0.52: $0.15 to $0.17 for the first turn, when the coach reads the materials, then about $0.01 a turn. Then, each time more than five minutes passed between the coach's turns, as they may during a long practice conversation, he read the materials afresh, for about $0.15 more. The materials are now kept for an hour instead (`cachedForAnHour` in `src/anthropic.ts`), which costs more to write: worked out from those figures, and not yet measured, the first turn comes to about $0.26 and a whole session to about $0.61, and the materials are read afresh, for about $0.24, only after a break of over an hour. So the daily allowance covers a session with two such breaks, and the monthly one a session every day of a 31-day month.

| Limit | Value |
| --- | --- |
| One trainee, a day | $2 |
| One trainee, a month | $30 |
| The whole site, a day | $15 |
| The whole site, a month | $200 |
| Messages a minute | 6 |

No turn speaks of the dollars any more: the sittings are what a person sees. When a limit is reached, see [When training ends](#when-training-ends).

Once the site has spent $160 in a month, four fifths of its monthly limit, the daily budget shrinks to what is left divided by the days left. The site's key is the author's personal one, so the only backstop behind these limits is whatever limit that account has.

The owner has no allowance and no sittings. Signed in with the owner token, he is held only by the six messages a minute; what he spends is limited by his own Anthropic account alone, and is left out of the site's daily and monthly totals, so his training never uses up the budget of the people he invites. The owner's page still lists what he has spent.

## Set up, once

Run these from the `site` folder. On this machine use `npm.cmd` and `wrangler.cmd`.

1. `npm.cmd install`
2. `wrangler.cmd d1 create bootcamp-site`, then put the `database_id` it prints into `wrangler.jsonc`.
3. `wrangler.cmd d1 execute bootcamp-site --remote --file=schema.sql`
4. `wrangler.cmd deploy`
5. `wrangler.cmd secret put ANTHROPIC_API_KEY` (the author's personal Anthropic key)
6. `wrangler.cmd secret put OWNER_TOKEN` (a long random string of your own; it is your sign-in for step 1)

Until both secrets are set, no one can sign in: without the owner token every code is refused, and without the Anthropic key the site says it has no key for the coach. The same holds when you run it locally with a `.dev.vars` file. Then open the address `deploy` printed, and sign in with the owner token.

A third secret, `NAMES_TOKEN`, opens one address, `GET /api/name-hashes`, and nothing else. It gives the trainees' names only as salted hashes (`src/names.ts`), for the repo's privacy check, which asks for them each time it runs, so no step is needed when you invite someone. Set it once, the same long random string in both places: `wrangler.cmd secret put NAMES_TOKEN`, and the secret `NAMES_TOKEN` in the repo's `privacy` environment. Until it is set, that address is shut.

## Invite someone

Open `/admin` on the site and sign in with the owner token. Type the person's name and choose "Create invite code". The code is shown at once and listed beside the person's name afterwards. The site checks sign-ins against a hash, and keeps the code itself sealed with a key made from `OWNER_TOKEN`, so changing that token hides the listed codes (the codes still work). An invite made before codes were kept shows "not kept"; to clear those, apply `delete-old-invites.sql` once (`wrangler.cmd d1 execute bootcamp-site --remote --file=delete-old-invites.sql`) and make new invites. Give the person the code and the site's address. He enters the code once on his device, picks a group, and trains by voice.

The same page shows what each person has spent today and this month, lets you revoke or restore an invite, and pauses all training. Under "Training log" it shows each person's sessions, with what each cost and how much of that was hearing, the card the coach saved in each, and what was said. Under "Sign-ins" it lists the last hundred times a code was entered, accepted or refused; after twenty refusals in ten minutes from one place, that place is turned away for a while. Each person has his own allowance, sessions and training log.

## Put it on the home screen

The site can be added to a phone as an app: its own icon, and a window with no browser bar. Nothing is installed from a store, and every change to the site reaches it at once.

- **Android, in Chrome:** open the site, then the menu (⋮), then "Add to home screen" and "Install".
- **iPhone, in Safari:** open the site, then Share, then "Add to Home Screen".

The app opens the training page. An iPhone keeps the app's storage apart from Safari's, so there the invite code is entered once more in the app. What makes it an app is `public/manifest.webmanifest` and the icons it names (`icon-192.png`, `icon-512.png`, and `icon-maskable-512.png`, which Android may crop to a circle); `test/manifest.test.ts` checks that they agree. The owner's page stays a page in the browser.

## Pause everything

The owner's page has a "Pause all training" button. From a terminal:

`wrangler.cmd d1 execute bootcamp-site --remote --command "INSERT INTO settings (key, value) VALUES ('kill', '1') ON CONFLICT(key) DO UPDATE SET value = '1'"`

Set the value to `'0'` to resume.

## What is kept, and for how long

A trainee's card is kept, since it is how the coach remembers his progress. What was said in a session is kept for good while `KEEP_CONVERSATIONS_DAYS` in `wrangler.jsonc` is `"0"`, as it is now. Set it to a number of days, such as `"14"`, and a job that runs once a day removes what was said in a session that many days after it was last used; the notice on the sign-in page ("Where your words go" in `public/index.html`) must then say so. The session's group, number of turns and cost stay on record. A trainee who starts a group again removes its cards and sessions himself, at once ("His progress" above); what they cost stays in the usage record.

## Server logs

**Whether the coach can answer** is asked of the live site after each deploy: `POST /api/coach-check`, with no sign-in, makes one small call for training and one for practice, on the site's own key and with the coach's own model and tools (about two cents in all), and answers `{"ok": true}`, or `false` with one word for why. It can't be made to spend: its answer holds until the next deploy, and a call that failed, which costs nothing, is made again at most every fifteen seconds.

The Worker's logs are kept by Cloudflare (`observability` in `wrangler.jsonc`). Each turn logs who, which session, which models were called, the cost, any error, and how long the trainee waited: `first_word_ms` until the first word could be spoken, `call_done_ms` until each model call was back, and `ms` until the turn was over. `previous_wait_ms` is how long he waited to hear the reply before, and beside it `previous_voice` says which voice spoke that reply, `new` or `browser`; for the browser's, `previous_voice_why` says why: `not offered`, `not downloaded`, `can't run` (the device can't run it) or `failed` (the voice would not load or failed to speak on that page, or the page died with it). An iPhone page that only needs loading afresh, because it has already spoken in the browser's voice, is logged as `not downloaded` unless the voice failed there. It never logs what was said. Read them in the Cloudflare dashboard under Workers & Pages, `bootcamp-site`, Logs, or watch them live with `wrangler.cmd tail bootcamp-site`.

## Check a change

- `npm.cmd run typecheck`
- `npm.cmd test` (limits, prices, invite codes, what is sent for the coach, what is kept of a turn, and what starting a group again removes; no model is called)
- `npm.cmd run check-bundle` (builds the Worker without deploying it)
- `cd rounds; node speaking.mjs` (the page's speaking of a streamed reply in a real browser, run with a stand-in for the browser's voice and again with one for the new voice: the first sentence is spoken while the rest is arriving, and a reply cut short or broken off ends rightly; for the new voice also who says what, that no gap falls, that the screen and the buttons follow what is heard, and that the browser's voice takes over when it fails; free)
- `cd rounds; node listening.mjs` (the page's listening in a real browser, with stand-ins for its voice detector and the site's hearing: an answer said with pauses is sent whole, one his voice has finished is sent at once, a piece said while another is being heard is not dropped, and a coach's turn of 70 seconds on a stand-in iPhone brings up no box, which takes that long to check; free)
- `cd rounds; node picking-up.mjs` (picking a session up again, in a real browser with a stand-in for the site: a session the site still has is picked up with a resume turn and none of its old words said, and one it no longer has is not spoken from; free)
- `cd rounds; node screens.mjs` (the progress screens and the live screen in a real browser, with a stand-in for the site: home at four screen sizes, a group's path, the tactic board, the milestones, the live buttons, the progress panel, a round's scores after End, a site that is shut, and starting a group again; with `SHOTS` set to a folder, it saves a screenshot of each; free)
- `cd rounds; node bare-browser.mjs` (browsers that lack what the page leans on, in a real browser: with no speech synthesis, as in Android's WebView and so DuckDuckGo on Android, the page says it can't train and names three browsers that can, clear of the strip DuckDuckGo's address bar cuts off the foot of the page; with no storage, as in a private window in Falkon, he can still sign in and choose a group; free)
- `cd rounds; node voices.mjs` (the voice the coach speaks with, chosen from stand-in voice lists of Edge, Chrome, a Mac, an iPhone and Android, and who is offered the new voice; free)
- `cd rounds; node real-voice.mjs` (by hand, after `node ../scripts/fetch-rules.mjs`: the real new voice in a real browser, downloading its 67 MB from Hugging Face; each voice says a sentence, and it prints the time to the first sound and how many times faster than speech it was made; nothing is played; free)

## Train on it as a trainee would

`rounds/run.mjs` runs a private copy of the site (its own empty database, wholly local), opens its page in a real browser, signs in with a fresh invite, picks a group and trains for a few turns. Only the microphone, the site's hearing and the voice are stood in for: a Claude Code agent plays the trainee from the round's instructions (`rounds/short-round.md`), and a second one grades the transcript. It also checks, without a model, that every turn was answered and spoken, that the cost was recorded and stayed within the cap, and that the owner's page shows the session. `rounds/practice-mode.md`, run by hand with a $1.50 cap, holds a practice conversation instead, from its start to the coaching, and checks also that nothing was saved to the card. `rounds/practice-sample.md` holds the same practice conversation for any group (`--group`) and topic (`--topic`, a topic's id, `random`, or `any` for the page's Any topic, where the topic the site picked is read from the copy's database); each release runs it once for every group (`site-round.yml`).

It uses the author's Claude subscription, so it never runs on a schedule or a pull request. It runs at a release that changes what the site bundles, and by hand from Actions, "site round" (`.github/workflows/site-round.yml`). Since Dec 9, 2026, at the author's word, all of it runs on his subscription (`CLAUDE_CODE_OAUTH_TOKEN`, in the `measure` environment): the trainee, the grader, and the coach, whose calls the copy sends to the coach bridge of `local/` (`COACH_ENGINE` set to `claude-code`), which the round starts beside it. The copy is given no API key. Every spending limit of the copy is still set to the cap (`--cap`, $1 unless told otherwise), counted at API prices, so a round that runs long is stopped by the site itself.

On this machine, from `site`, with `claude` signed in: `cd rounds; npm.cmd install; npx.cmd playwright install chromium; cd ..`, then `node rounds/run.mjs --cap 0.5`. Started from a session of the Claude desktop app, it uses the copy of Claude Code that app runs.

**The testers.** The same script also trains as each tester in `rounds/testers/`: simulated trainees of kinds the tests do not have, such as one who argues well and mocks. A tester's round is not graded. Its session is kept whole and read afterwards, and only what holds up is proposed to the author (`rounds/testers/README.md`). The testers train with every other release that changes what the site bundles, beside the round above, and by hand when the "site round" is started with "all", or the names of the testers to run (such as `zealous,arguer`), in its "testers" box. Each may cost up to the cap; nothing in them can fail a release.

## Not built yet

Email sign-in, email alerts at $10 and $16, a page where a trainee can read his own training log, a way to delete a person's records, and serving approved fixed pieces with no model call.

To run the site on this machine, give Wrangler a short folder for its local database, since the repo's own path may be too long for it: `wrangler.cmd dev --persist-to C:\wstate`, after `wrangler.cmd d1 execute bootcamp-site --local --persist-to C:\wstate --file=schema.sql`, with `OWNER_TOKEN` and `ANTHROPIC_API_KEY` in a `.dev.vars` file. Don't add `--local` to `wrangler.cmd dev`: it keeps the trainee's voice from reaching the speech model, and the coach answers every turn with "I didn't catch that."

To run it with the coach on your own Claude subscription instead of the API key, use `npm run local`: see [local/README.md](local/README.md). It is for the owner alone, and never for invited trainees.


