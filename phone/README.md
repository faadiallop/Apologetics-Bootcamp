# Test on a phone

This starts a virtual Android phone (Chrome) and a virtual iPhone (Safari) on GitHub's free runners, and runs a test on both. The test taps, types, takes pictures, and speaks recorded lines into the phone's microphone. It uses no secret and makes no paid call.

## Run it

On GitHub: **Actions**, **phone**, **Run workflow**. Pick the phones and the test file. GitHub shows that button once `phone.yml` is on `main`; until then, a push to this branch that changes `phone/` starts a run of both.

The Android run takes about 4 minutes and the iPhone run about 18, most of it setting up the Mac and waiting for the phone to start. The iPhone's Mac installs its sound device afresh each time.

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
| `phone.tapToRun(selector, fn)` | Taps, and runs `fn` in answer to the tap. A phone lets a page speak or hear only once a tap has asked for it |
| `phone.until(what, fn)` | Waits until `fn` is true in the page |
| `phone.say(clip)` | Speaks a clip from `clips/` into the microphone |
| `phone.tapOutsideThePage(labels)` | Taps buttons outside the page. Leave to use the microphone is given without asking |
| `phone.shot(name)` | Takes a picture of the whole screen |
| `phone.reach(port)` | Lets the phone open a server on the runner, as `http://localhost:port` |

A step fails when it throws or returns `{ ok: false }`. `tests/bootcamp.mjs` is a full example: it serves the boot camp's page with stand-ins for the coach and the speech model (`tests/bootcamp-server.mjs`), so nothing reaches the live site.

## The clips

`clips/clips.json` lists nine trainee lines and the test file each comes from. `python3 phone/clips/make.py --check` fails if a line is no longer in that file. To add a clip, add its line there and run `make.py` as its first lines say.

## What it cannot show

- **Speed and heat.** A virtual phone runs on the server's own processor, so it does not show how fast a page is on a real phone, or what it does to the battery.
- **Real sound.** The clips reach the microphone without a room, a street, a Bluetooth headset or the phone's own echo.
- **Interruptions.** Calls, a locked screen, other apps and a weak signal are not tried.
- **Chrome as it is today, with voice.** Android 14's Chrome is 113. Android 16 has 133 (`android` set to 36), but its microphone lost most clips.

Check a release that changes the voice on a real phone too.

## In another repo

Copy `phone/` and `.github/workflows/phone.yml`, and write that repo's own file in `tests/`. Only `tests/bootcamp*.mjs` and `clips/` belong to the boot camp. GitHub's runners are free for public repos only; a private repo uses up its account's minutes, and Mac minutes cost most.
