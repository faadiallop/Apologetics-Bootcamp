# Test on a phone

This starts a virtual Android phone (Chrome) and a virtual iPhone (Safari) on GitHub's free runners, and runs a test on both. The test taps, types, takes pictures, and speaks recorded lines into the phone's microphone. It uses no secret and makes no paid call.

## Run it

On GitHub: **Actions**, **phone**, **Run workflow**. Pick the phones and the test file. GitHub shows that button once `phone.yml` is on `main`; until then, a push to this branch that changes `phone/` starts a run of both.

The run's page has one artifact for each phone, `phone-android` and `phone-iphone`: a picture after every step, `results.json`, the sound the page heard, and the driver's log.

## Write a test

A test is one file in `tests/`, and the same file runs on both phones. This one opens a page, taps a button and answers by voice:

```js
import { openPhone, steps } from "../phone.mjs";

const phone = await openPhone();
await steps(phone, [
  ["opens", async () => { await phone.open("https://example.com/"); }],
  ["answers", async () => { await phone.tap("#start"); await phone.say("how-do-you-know"); }],
]);
```

| Call | What it does |
| --- | --- |
| `phone.open(url)`, `phone.back()` | Goes to a page, or back |
| `phone.tap(selector)`, `phone.type(selector, text)` | Waits for the element, then taps it or types in it |
| `phone.run(fn, ...args)` | Runs `fn` in the page and gives back its result |
| `phone.until(what, fn)` | Waits until `fn` is true in the page |
| `phone.say(clip)` | Speaks a clip from `clips/` into the microphone |
| `phone.tapOutsideThePage(labels)` | Taps the system's own buttons, such as Allow |
| `phone.shot(name)` | Takes a picture of the whole screen |
| `phone.reach(port)` | Lets the phone open a server on the runner, as `http://localhost:port` |

A step fails when it throws or returns `{ ok: false }`. `tests/bootcamp.mjs` is a full example: it serves the boot camp's page with stand-ins for the coach and the speech model (`tests/bootcamp-server.mjs`), so nothing reaches the live site.

## The clips

`clips/clips.json` lists nine trainee lines and the test file each comes from. `python3 phone/clips/make.py --check` fails if a line is no longer in that file. To add a clip, add its line there and run `make.py` as its first lines say.
