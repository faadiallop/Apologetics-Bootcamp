# The website

A Cloudflare Worker that runs the boot camp skill, by voice only, for the owner and the people he invites, and keeps the cost within a fixed budget.

## How a turn is answered

The Worker holds the Anthropic key. The browser never sees it. For each message it:

1. checks who is asking (the owner's token, or an invite code that still stands), the pause switch and that person's spending limits (an invited person's; the owner has none), before anything is spent;
2. asks the **coach**: one model (Sonnet), with the whole skill, the group's materials and the whole session so far. He answers every turn. He teaches, plays the member in a practice conversation, pauses with a hint, coaches the round and saves the card, as the skill has one coach do, and as it runs in Claude's own app. No other model speaks, so nothing is handed from one to another;
3. sends the reply to the page as it is written, so the page speaks the first sentence while the rest is on its way (see below);
4. records what each call cost, from the token counts the API reports, and saves the session and the trainee's card.

**The reply is streamed.** A turn that begins is answered as a stream of events (`text/event-stream`). Each `say` event carries the next words of the reply; the page speaks each sentence as soon as it is whole. One `end` event closes the stream, with the whole reply, the session and the cost, or with the error and its `status`. A turn refused before anything is spent (not signed in, a limit reached, training paused) is still answered whole, as JSON with its status.

**Where a practice conversation begins and ends** is marked by the coach with two tools (`start_round`, `end_round`), for the log and for a round's record only: the reply carries `in_round` and `round`. Who speaks never turns on the mark, so a coach who forgets it still carries the conversation. When he saves a card, the site gives it back to him with the trainee's next line, since only his spoken words are otherwise kept; a card cut off part-way is not saved, and he is told to save it again.

The skill's files are bundled in when the Worker is built (`src/materials.ts`), so a change to the skill reaches the site at the next deploy. Each release deploys the site from `main` by itself (`.github/workflows/release.yml`), once the `release` environment holds a Cloudflare token; a deploy by hand, as below, still works. A group's fixed pieces are included only once its file is marked approved.

## The coach's voice

The coach speaks with a voice the trainee's own browser gives, free of charge: nothing is sent to a speech service. A browser that has no voice to give can't train: Android's WebView has none, so DuckDuckGo on Android and the browsers inside other apps can't. There the page says so, under the bars, and names three browsers that can: Chrome, Edge or Samsung Internet on Android, and Chrome, Edge or Safari elsewhere. The page picks the best one the browser has (`pickVoice` in `public/index.html`): Edge's natural voices first, which Edge has on every system; then an iPhone's or Mac's Premium or Enhanced voices, which the trainee can download under Settings, Accessibility, Spoken Content, Voices; then Chrome's Google voices; then the system's default. The Mac's joke voices are never chosen.

The member of a practice conversation speaks in a voice of his own, so the trainee hears who is speaking without a name or cue said aloud. The coach puts the member's words between `<member>` and `</member>` (`prompts/coach-on-the-site.md`); the page drops the marks and speaks those words with the best voice left once the coach's speaker is set aside, or, on a browser with one voice, with the coach's voice pitched lower. Nothing else reads the marks: the session keeps them as the coach wrote them, and a site round's transcript shows each voice on its own line (`rounds/heard.mjs`).

## Tapping the bars

While training, the bars are the only control besides End. A tap does the next thing, and the caption under the bars says what that is:

| What is happening | What a tap does | Caption |
| --- | --- | --- |
| The coach is speaking | Cuts him short and listens | "Tap the bars to interrupt" |
| The coach is listening | Pauses: the page stops listening at once and anything half heard is dropped; the bars dim | "Speak now. Tap the bars to pause" |
| Paused | Listens again | "Paused. Tap the bars to resume" |
| The coach is thinking | Nothing | "Thinking…" |

What the coach had left to say when he was cut short is not spoken again; the trainee can ask him to repeat it. If he is cut short while his reply is still being written, the caption shows "Thinking…" until it is whole, and then he listens: the turn has to be saved before the next one is sent. On a keyboard, the space bar does the same as a tap.

## How the trainee is heard

The page hears him itself; the browser's own speech recognition is not used. It misheard words a trainee needs ("Injil" came out as "angel"), and it stopped at his first short pause.

1. **A voice detector in the page** (Silero VAD, loaded from jsDelivr at a fixed version) marks where his speech starts and stops. Nothing leaves the device while he is silent or while the coach speaks.
2. **Each piece he says, up to a pause of 0.6 seconds, is sent to `/api/listen`** as sound. After the same checks as a turn, two models on Workers AI hear it at once (`src/listen.ts`): Whisper writes down his words, helped by a short list of words it would otherwise misspell (`WORDS`), and Smart Turn judges from his voice whether he has finished.
3. **His answer is sent as a turn** when Smart Turn says he has finished, or when he has been quiet for two seconds, whichever comes first (`MORE_MS` in `public/index.html`). If he starts speaking again first, the page waits for him. So a breath mid-answer does not send half of it.

Measured on Workers AI in November 2026, a piece takes about two seconds to hear (1.1 to 2.7 over six tries), so his answer goes about two and a half seconds after he stops. Each piece heard is logged with its length, the number of words, Smart Turn's verdict and how long each model took; never what he said.

**What it costs.** Hearing is priced by the minute of sound: $0.00085 at list price for both models, about a twentieth of a cent. Workers AI's free daily allowance (10,000 "neurons") covers two to three and a half hours of it a day (Cloudflare's pages give Smart Turn's price two ways, about sixty times apart). Each piece is still written down at list price as a `listen` row and counts against the same limits as a turn, so the limits err on the side of stopping early.

**Streamed hearing, the site's way now (`HEARING` in `wrangler.jsonc`).** Set to `"flux"`, the page streams his voice to `/api/listen-stream` (a WebSocket) while the coach listens, and Deepgram Flux on Workers AI writes his words down as he speaks and says when he has finished (`src/stream.ts`). So when he stops there is no piece left to hear and no separate guess at whether he has finished. It waits for an end-of-turn confidence of 0.9, and ends the turn 2 seconds after his last word when it is never that sure. It costs $0.0077 a minute of listening, silence included, about $0.46 an hour, written down as `listen` rows like Whisper's. Timed against Whisper on Dec 1, 2026 on six recorded answers, three rounds each (`scripts/time-hearing.mjs`): his answer went a median of about 1.7 seconds after his last word, against 2.6 with Whisper, and neither cut off an answer at a one-second pause. When connecting to the model took 1.5 to 3.5 seconds instead of the usual 0.2 to 0.7, a short answer waited longer (up to 8 seconds). So the page opens the connection ahead, as the coach begins his last sentence, and hands it to the listener when he stops. The model closes a connection that hears nothing for about five seconds, so if the coach is still speaking after 3 seconds the page sends silence to keep it open (billed like speech); one nobody takes within 30 seconds is closed. Timed the same day on two clips with a 3-second connection forced: 4.0 seconds after the last word when opened as the coach listens, against 1.5 to 1.7 opened ahead; with no slow connection, twelve answers each way waited the same (a median of 1.68 seconds). The owner trained a session on it the same day: the model decided he had finished 0.24 to 1.6 seconds after his last word, no answer was cut off, and the site uses it since (`"flux"`). **On the Workers Free plan it lasts about 14 minutes a day.** Workers AI prices it at about 700 "neurons" a minute (its $0.0077 at $0.011 per 1,000), and the account has 10,000 free a day, shared by the live site, local copies and tests. Past them every Workers AI call fails until 00:00 UTC, Whisper's included, and the site's own limits do not stop it first. On Workers Paid, use past the free 10,000 is billed instead.

## When training ends

The coach never ends a training on its own; it goes on, round after round, until one of these stops it:

| What stops it | What the trainee sees | Can he carry on? |
| --- | --- | --- |
| He taps End, at the top right | "You ended the training" | Yes, at once |
| His allowance for the day or the month is used up | "Today's (or this month's) allowance is used up", with the local time it renews | No, until it renews |
| The site's budget for the day or the month is used up | "Training is closed for today (or this month)", with when it opens | No, until it opens |
| The owner pauses training | "Training is paused" | No, until the owner resumes it |
| The owner revokes his invite | The sign-in sheet, with "Your invite code is no longer accepted" | No, unless the owner restores it or gives him a new code |
| The session was cleared after 14 days idle | "That session has ended" | Yes, as a new session |
| More than six messages in a minute | "That was too fast for the site" | Yes, after a minute |
| Anthropic's service is overloaded | "The coach is busy" | Yes, after a moment |
| The microphone is blocked, or fails | "The microphone is blocked" or "The coach couldn't hear you" | Yes, once it works |

The coach says the reason aloud, and the group sheet comes back with it at the top. When he can't carry on, the groups are greyed out. The foot of the sheet shows how much of his allowance is left, today's or this month's, whichever is less.

When he picks the same group again, he carries on in the same session: the page asks the site whether that session still stands (`GET /api/session`), and if it does, sends the coach a turn that has no words of his, marked `resume` (`resumeTurn` in `src/engine.ts`), and the coach carries on from where he left off: one short sentence to bring him back, then the step he was on, with no welcome, recall or recap. A practice conversation that was running is over, and he starts a new one for the same drill. The coach's last words are not said again. If the site no longer has it, nothing of it is said and a new session starts at once. The same holds after a reload or on another day; a session picked up on a later day tells the coach today's date, for his card. The page keeps each group's session on that device for that sign-in. A new session starts only when the old one was cleared. It begins from his newest card, so rounds he finished carry over.

## Limits

Set in `wrangler.jsonc` under `vars`, in US dollars. They are sized so that each of five invited trainees can finish a session of about 40 turns every day. A session has no turn limit of its own: the allowances, the site's budget and the pace bound it (the 40-turn limit was removed on Dec 1, 2026, after it cut off a drill part-way). The coach's calls on the live site (Nov 27 to 30, 2026) put a whole session at about $0.52: $0.15 to $0.17 for the first turn, when the coach reads the materials, then about $0.01 a turn. Then, each time more than five minutes passed between the coach's turns, as they may during a long practice conversation, he read the materials afresh, for about $0.15 more. The materials are now kept for an hour instead (`cachedForAnHour` in `src/anthropic.ts`), which costs more to write: worked out from those figures, and not yet measured, the first turn comes to about $0.26 and a whole session to about $0.61, and the materials are read afresh, for about $0.24, only after a break of over an hour. So the daily allowance covers a session with two such breaks, and the monthly one a session every day of a 31-day month.

| Limit | Value |
| --- | --- |
| One trainee, a day | $1.25 |
| One trainee, a month | $21 |
| The whole site, a day | $4.00 |
| The whole site, a month | $105 |
| Messages a minute | 6 |

When a turn takes a person past four fifths of an allowance (the day's or the month's), the coach's voice tells him so, once. While training, a note under the bars stays up after that. When a limit is reached, see [When training ends](#when-training-ends).

Once the site has spent $84 in a month, the daily budget shrinks to what is left divided by the days left. The site's key is the author's personal one, so the only backstop behind these limits is whatever limit that account has.

The owner has no allowance. Signed in with the owner token, he is held only by the six messages a minute; what he spends is limited by his own Anthropic account alone, and is left out of the site's daily and monthly totals, so his training never uses up the budget of the people he invites. The owner's page still lists what he has spent.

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

The same page shows what each person has spent today and this month, lets you revoke or restore an invite, and pauses all training. Under "Training log" it shows each person's sessions, the card the coach saved in each, and what was said. Under "Sign-ins" it lists the last hundred times a code was entered, accepted or refused; after twenty refusals in ten minutes from one place, that place is turned away for a while. Each person has his own allowance, sessions and training log.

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

A trainee's card is kept, since it is how the coach remembers his progress. What was said in a session is removed 14 days after the session was last used (`KEEP_CONVERSATIONS_DAYS` in `wrangler.jsonc`), by a job that runs once a day. The session's group, number of turns and cost stay on record.

## Server logs

The Worker's logs are kept by Cloudflare (`observability` in `wrangler.jsonc`). Each turn logs who, which session, which models were called, the cost, any error, and how long the trainee waited: `first_word_ms` until the first word could be spoken, `call_done_ms` until each model call was back, and `ms` until the turn was over. It never logs what was said. Read them in the Cloudflare dashboard under Workers & Pages, `bootcamp-site`, Logs, or watch them live with `wrangler.cmd tail bootcamp-site`.

## Check a change

- `npm.cmd run typecheck`
- `npm.cmd test` (limits, prices, invite codes, what is sent for the coach and what is kept of a turn; no model is called)
- `npm.cmd run check-bundle` (builds the Worker without deploying it)
- `cd rounds; node speaking.mjs` (the page's speaking of a streamed reply in a real browser, with a stand-in for its voice: the first sentence is spoken while the rest is arriving, and a reply cut short or broken off ends rightly; free)
- `cd rounds; node listening.mjs` (the page's listening in a real browser, with stand-ins for its voice detector and the site's hearing: an answer said with pauses is sent whole, one his voice has finished is sent at once, and a piece said while another is being heard is not dropped; free)
- `cd rounds; node picking-up.mjs` (picking a session up again, in a real browser with a stand-in for the site: a session the site still has is picked up with a resume turn and none of its old words said, and one it no longer has is not spoken from; free)
- `cd rounds; node sheets.mjs` (the sign-in and group sheets in a real browser at four screen sizes: only one sheet is ever to be seen, and the one that is away shows no edge under it; free)
- `cd rounds; node bare-browser.mjs` (browsers that lack what the page leans on, in a real browser: with no speech synthesis, as in Android's WebView and so DuckDuckGo on Android, the page says it can't train and names three browsers that can, clear of the strip DuckDuckGo's address bar cuts off the foot of the page; with no storage, as in a private window in Falkon, he can still sign in and choose a group; free)
- `cd rounds; node browsers.mjs` (the page in Chromium, as in Chrome, Edge, Brave, Opera, Vivaldi and Samsung Internet, and WebKit, as in Safari and every iPhone browser, at four screen sizes, as it is and with each feature it uses taken away: speech, the microphone, AudioWorklet, the voice detector, ResizeObserver. It raises no error, and shows wholly on screen either the sign-in sheet or, in a browser that cannot train, the line saying so; free; needs `npx playwright install chromium webkit`)
- `cd rounds; node voices.mjs` (the voice the coach speaks with, chosen from stand-in voice lists of Edge, Chrome, a Mac, an iPhone and Android; free)

## Train on it as a trainee would

`rounds/run.mjs` runs a private copy of the site (its own empty database), opens its page in a real browser, signs in with a fresh invite, picks a group and trains for a few turns. Only the microphone and the voice are stood in for: a Claude Code agent plays the trainee from the round's instructions (`rounds/short-round.md`), and a second one grades the transcript. It also checks, without a model, that every turn was answered and spoken, that the cost was recorded and stayed within the cap, and that the owner's page shows the session.

It is paid for, so it never runs on a schedule or a pull request. It runs at a release that changes what the site bundles, and by hand from Actions, "site round" (`.github/workflows/site-round.yml`). The site's replies use the author's personal key from its own secret, `SITE_TEST_ANTHROPIC_API_KEY`, never the live site's secret, and every spending limit of the copy is set to the cap (`--cap`, $1 unless told otherwise). The trainee and the grader run on the author's subscription, `CLAUDE_CODE_OAUTH_TOKEN`. Both secrets live in the `measure` environment.

On this machine, from `site`, with `claude` signed in: `cd rounds; npm.cmd install; npx.cmd playwright install chromium; cd ..`, then `node rounds/run.mjs --cap 0.5`, with `SITE_TEST_ANTHROPIC_API_KEY` set in the terminal.

**The testers.** The same script also trains as each tester in `rounds/testers/`: simulated trainees of kinds the tests do not have, such as one who argues well and mocks. A tester's round is not graded. Its session is kept whole and read afterwards, and only what holds up is proposed to the author (`rounds/testers/README.md`). The testers train with each release that changes what the site bundles, after the round above, and by hand when the "site round" is started with "all", or the names of the testers to run (such as `zealous,arguer`), in its "testers" box. Each may cost up to the cap; nothing in them can fail a release.

## Not built yet

Email sign-in, email alerts at $10 and $16, a page where a trainee can read his own training log, a way to delete a person's records, and serving approved fixed pieces with no model call.

To run the site on this machine, give Wrangler a short folder for its local database, since the repo's own path may be too long for it: `wrangler.cmd dev --persist-to C:\wstate`, after `wrangler.cmd d1 execute bootcamp-site --local --persist-to C:\wstate --file=schema.sql`, with `OWNER_TOKEN` and `ANTHROPIC_API_KEY` in a `.dev.vars` file. Don't add `--local` to `wrangler.cmd dev`: it keeps the trainee's voice from reaching the speech model, and the coach answers every turn with "I didn't catch that."

To run it with the coach on your own Claude subscription instead of the API key, use `npm run local`: see [local/README.md](local/README.md). It is for the owner alone, and never for invited trainees.


