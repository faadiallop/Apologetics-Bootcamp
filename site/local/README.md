# Running the site on this machine, with the coach on your Claude subscription

This is how the site runs on your own computer. The coach answers through Claude Code, signed in as you, so his turns count against your Claude plan, not the API key's credit. The live site is not touched: it always runs on the API key. The Worker obeys this mode only at a local address (127.0.0.1 or localhost), and a test checks that (`test/local-coach.test.ts`).

It is for you alone. Anthropic doesn't allow a Claude plan to answer other people's requests, so never use it for invited trainees or put it where anyone else can reach it.

## Start it

In PowerShell:

```powershell
cd "$HOME\Apologetics-Bootcamp\site"
npm run local
```

Then open http://127.0.0.1:8787 and sign in with the `OWNER_TOKEN` in `site\.dev.vars`. Press Ctrl+C in that window to stop it.

The first time on a new machine, run `npm install` in `site` first, and set up the database: `npx wrangler d1 execute bootcamp-site --local --persist-to C:\wstate --file=schema.sql`.

`npm run local` starts two things: the coach bridge (`coach-bridge.mjs`, on port 8788) and the site (`wrangler dev`, on port 8787). `--port` and `--state` change the site's port and where its database is kept, for example `npm run local -- --port 8790`.

## Which coach answers

The setting in `site/coach.json` names the coach of training and of practice: the model, the effort (`low`, `medium` or `high`), whether he may think before he speaks, and whether the helps for Haiku are on. The live site and this copy both go by it. To try another coach here for one run, without changing it, name one:

```powershell
npm run local -- --coach haiku:low
```

A name is `haiku` or `sonnet`, then `:low`, `:medium` or `:high`, then `:no-thinking` and `:helps` where they are wanted, such as `haiku:low:no-thinking:helps`. Sonnet refuses `:no-thinking`. The name holds for training and practice alike, and the live site ignores it. A round takes the same (`node rounds/run.mjs --coach haiku:low`), and a replay takes it in `REPLAY_COACH`.

## What it needs

- **Claude Code, signed in as you.** The bridge uses the copy the Claude desktop app keeps, or `claude` if it is on your PATH, or the file you name in `CLAUDE_BIN`. If you have never signed in to Claude Code on this machine, run it once and sign in.
- **Wrangler signed in to Cloudflare** (`npx wrangler login`), because the trainee's voice is still heard by Workers AI on your Cloudflare account. That is why the site runs without `--local`: with it, the coach can't hear anything and says the site's hearing failed.

## How it works, and how it differs from the live site

The Worker can't start a program, so for each coach turn it sends the request to the bridge, which runs `claude -p` with the coach's own system prompt, model and effort (see above) and three tools (served by `coach-tools.mjs`), and streams his words back as he writes them. One Claude Code session follows each session of the site, resumed turn by turn. In a practice that session is the member's: each hint or coaching of the coach's is a session of its own, begun from the talk so far and never resumed, so that the trainee's replies, which only the coach is given, never reach the member.

A free check (`test/pinned-claude.test.ts`) holds what the model is sent from here against what the live site sends, with the Claude Code that `measure/pins.json` names and a stand-in for Anthropic on the same machine; its differences are listed in `test/request-differences.ts`. To run it, name that Claude Code in `PINNED_CLAUDE_BIN`.

It is close to the live site, but not the same. The measure judges the coach on the API; the site round runs him through this bridge, on the subscription, since Dec 9, 2026, at the owner's word:

- Claude Code adds a little of its own to each call, and the tools are named `mcp__coach__start_round` and so on. The coach is told those names.
- His thinking is the model's own. For a coach without thinking, the bridge adds `thinking: disabled` to Claude Code's requests (`CLAUDE_CODE_EXTRA_BODY`).
- Where the bridge holds no session to go on in (after a restart, say, or for each hint and coaching of a practice), it writes the earlier turns as a Claude Code transcript and resumes that with the newest words, so the coach is given each turn as a turn. It removes the file when the run has ended.
- The cost the site logs for a turn is what it would have cost on the API. It isn't billed to the key; it counts against your plan's usage instead.

Claude Code keeps every coach session on disk, under `%USERPROFILE%\.claude\projects\`, in the folder named after `bootcamp-coach`. They add up over time. Delete that folder when you need the space; it holds nothing the site needs once a session is over.
