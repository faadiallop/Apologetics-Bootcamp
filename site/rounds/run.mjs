// A site round: one short training on a private copy of the site, used as a trainee uses it.
//
// The Worker runs here (wrangler dev, with its own empty database), and a real browser opens
// its page, signs in with a fresh invite code, picks a group, and trains. Only the microphone
// and the voice are stood in for: what the trainee "says" comes from a Claude Code agent
// playing him, and what the coach "says" is captured instead of played. A second agent then
// grades the transcript against the round's statements, and those every conversation test is
// graded on (measure/every-turn/).
//
// A tester's round (rounds/testers/) has questions in place of statements. Its session is not
// graded here: the trainee is asked the questions once it is over, and the report is read
// afterwards (rounds/testers/README.md).
//
// Who pays for what: everything runs through Claude Code on the author's subscription
// (CLAUDE_CODE_OAUTH_TOKEN in CI, or a signed-in `claude` on his own machine), as he asked on Dec 9,
// 2026, after the API key's credit ran out mid-release; no API key is given to the copy.
//   - The coach: the copy runs with COACH_ENGINE = "claude-code" and sends each coach call to the
//     coach bridge (local/coach-bridge.mjs), which this starts beside it. The copy's spending limits
//     are all set to --cap, counted at API prices, so the site itself stops a round that runs long.
//     --coach-thinking has no effect on that path (local/README.md).
//   - The trainee and the grader, as before.
//
// A round that reaches a practice conversation (rounds/practice-round.md) gives the card the
// trainee comes back with, which is put in the copy's database before he signs in. It is also
// checked without a model: from the copy's log, a practice conversation began, it closed, and no
// reply or card was cut off. Each turn's wait, from that log, goes into the report.
//
// Usage, from site/: node rounds/run.mjs [--round rounds/short-round.md] [--cap 1]
//                    [--turns N] [--out round.json] [--headed]
//                    [--coach-thinking adaptive|between_tools]
// --coach-thinking overrides COACH_THINKING in wrangler.jsonc for this copy only, so that both
// settings can be graded on one commit. Each turn's thinking and first_word_ms, read from the
// copy's own log, go into the report.
// --cap is the round file's own Cap when not given, and $1 when the file gives none.
// It exits 0 when every script check and graded statement passed, and 1 otherwise.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { chromium } from "playwright";
import { everyTurnStatements, parseRound, roundProblems } from "./round-file.mjs";
import { claudeCommand } from "./claude-cli.mjs";
import { practiceChecks, turnLogReader, waits } from "./turn-log.mjs";
import { heardLines } from "./heard.mjs";

const SITE = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = parseArgs(process.argv.slice(2));
const ROUND = resolve(SITE, args.round ?? "rounds/short-round.md");
const OUT = args.out ? resolve(args.out) : null;
const TRAINEE_MODEL = args["trainee-model"] ?? "sonnet";
const GRADER_MODEL = args["grader-model"] ?? "opus";
const PORT = Number(args.port ?? 8799);
const BASE = `http://127.0.0.1:${PORT}`;
// Where the coach bridge listens: the copy sends each coach call there.
const BRIDGE = `http://127.0.0.1:${PORT + 1}`;
const TURN_TIMEOUT_MS = 180_000;
const THINKING = args["coach-thinking"];
// Wrangler is run by Node directly, not through npx or a shell, so that stopping it stops the
// server under it too, on Windows as well, and paths with spaces need no quoting.
const WRANGLER = join(SITE, "node_modules", "wrangler", "bin", "wrangler.js");
const log = (m) => console.error(`[round] ${m}`);

if (THINKING !== undefined && THINKING !== "adaptive" && THINKING !== "between_tools") fail("--coach-thinking must be adaptive or between_tools.");
let CLAUDE;
try { CLAUDE = claudeCommand(); } catch (error) { fail(error.message); }

const round = readRound(ROUND);
const CAP = Number(args.cap ?? round.cap ?? 1);
if (!(CAP > 0 && CAP <= 5)) fail("--cap must be more than 0 and at most 5 (US dollars).");
const MAX_TURNS = Number(args.turns ?? round.turns);
// What each line the trainee hears is headed with. A tester hears one voice, and is not told whose it is.
const HEARD = round.tester ? "You hear" : "Coach";

const report = {
  round: ROUND.startsWith(SITE) ? ROUND.slice(SITE.length + 1).replaceAll("\\", "/") : ROUND,
  kind: round.tester ? "tester" : "graded", trainee: round.name, commit: commit(),
  group: round.group, cap_usd: CAP, checks: [], graded: [], transcript: [], timing: [],
};
// The site's log line for each turn, as the copy prints it.
const logged = [];
const check = (name, pass, detail = "") => { report.checks.push({ name, pass: Boolean(pass), detail }); };

const work = mkdtempSync(join(tmpdir(), "site-round-"));
let server = null, browser = null, bridge = null;
try {
  await run();
} catch (error) {
  check("The round ran to its end", false, String(error?.message ?? error));
} finally {
  await browser?.close().catch(() => {});
  if (server) await stopServer(server);
  if (bridge) await stopServer(bridge);
  try { rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); } catch { /* a file still held open; the temp folder is left */ }
}
finish();

async function run() {
  // ---- a private copy of the site, with its own empty database and low limits
  if (await fetch(BASE + "/").catch(() => null)) throw new Error(`Something is already serving ${BASE}; stop it, or pass --port.`);
  const owner = randomBytes(24).toString("hex");
  // Wrangler reads secrets from a .dev.vars beside its config, so the copy gets a config of its
  // own in the temp folder, pointing back at the site's code. The site's own .dev.vars is untouched.
  const config = JSON.parse(readFileSync(join(SITE, "wrangler.jsonc"), "utf8").replace(/^\s*\/\/.*$/gm, ""));
  delete config.$schema;
  delete config.triggers;
  config.main = join(SITE, config.main);
  config.assets = { ...config.assets, directory: join(SITE, config.assets.directory) };
  const configFile = join(work, "wrangler.json");
  writeFileSync(configFile, JSON.stringify(config, null, 2));
  // No API key: the coach answers through the bridge, on the subscription.
  writeFileSync(join(work, ".dev.vars"), `ANTHROPIC_API_KEY=\nOWNER_TOKEN=${owner}\n`);
  const state = join(work, "state");
  log("Setting up the database");
  await sh([WRANGLER, "d1", "execute", "bootcamp-site", "--config", configFile, "--local", "--persist-to", state, "--file=schema.sql"]);
  const cap = CAP.toFixed(2);
  // The page hears through /api/listen, which the stand-ins answer with his words (fakeSpeech), so the
  // site's hearing models are never called. Streamed hearing (HEARING = "flux") would bypass them: it
  // goes over a WebSocket to Workers AI, which needs a Cloudflare sign-in that this round does not have
  // in CI (from Dec 2, without --local, the copy never started there). So the copy hears the plain way,
  // and runs wholly local. The listening itself is tested by rounds/listening.mjs.
  const vars = { USER_DAILY_USD: cap, USER_MONTHLY_USD: cap, SITE_DAILY_USD: cap, SITE_MONTHLY_USD: cap, SITE_TIGHTEN_AT_USD: cap, TURNS_PER_MINUTE: "1000", HEARING: "whisper",
    COACH_ENGINE: "claude-code", COACH_BRIDGE_URL: BRIDGE };
  log("Starting the coach bridge");
  bridge = startBridge();
  await waitFor(async () => (await fetch(BRIDGE + "/").catch(() => null))?.ok, 60_000, "the coach bridge to start", 500, bridge);
  if (THINKING) vars.COACH_THINKING = THINKING;
  server = startServer([WRANGLER, "dev", "--local", "--ip", "127.0.0.1", "--port", String(PORT), "--persist-to", state,
    "--config", configFile, "--var", ...Object.entries(vars).map(([k, v]) => `${k}:${v}`)]);
  log("Starting the site");
  await waitFor(async () => (await fetch(BASE + "/").catch(() => null))?.ok, 120_000, "the local site to start");

  // ---- the owner invites a trainee, as on /admin
  const invited = await api("POST", "/api/admin/users", owner, { name: "Site round" });
  check("The owner can invite a trainee", invited.ok && invited.body.code, `status ${invited.status}`);
  if (!invited.body.code) return;
  const code = invited.body.code;

  // ---- the card he comes back with, as if an earlier session had saved it
  if (round.card) {
    const listed = await api("GET", "/api/admin/users", owner);
    const id = listed.body?.users?.find?.((u) => u.name === "Site round")?.id;
    if (!id) throw new Error("The invited trainee was not listed, so his card could not be put in.");
    const quote = (t) => `'${String(t).replaceAll("'", "''")}'`;
    const sql = join(work, "card.sql");
    writeFileSync(sql, `INSERT INTO cards (session_id, user_id, grp, body, saved_at) VALUES `
      + `('earlier-session', ${quote(id)}, ${quote(round.group)}, ${quote(round.card)}, ${Date.now() - 86_400_000});\n`);
    await sh([WRANGLER, "d1", "execute", "bootcamp-site", "--config", configFile, "--local", "--persist-to", state, `--file=${sql}`]);
    log("His card is in the copy's database");
  }

  // ---- the browser
  log("Opening the browser");
  browser = await chromium.launch({ headless: !args.headed });
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));

  // The transcript, from what the page actually sent and got back.
  const turns = [];
  let asked = 0;
  page.on("request", (req) => { if (req.url().endsWith("/api/turn")) asked++; });
  let traineeTurns = 0, done = false, failedTurn = null, stoppedHimself = false;
  page.on("response", async (res) => {
    if (!res.url().endsWith("/api/turn")) return;
    const sent = res.request().postDataJSON()?.text ?? "";
    const body = await turnBody(res);
    const status = body.status ?? res.status();
    log(`Turn ${turns.length + 1}: ${status}`);
    turns.push({ status, sent, reply: body.reply ?? "", error: body.error ?? "", reason: body.reason ?? "" });
    report.transcript.push({ speaker: "trainee", text: sent });
    // "round" marks a turn where a practice conversation began or ended; "in_round", one inside it.
    if (status === 200)
      report.transcript.push({ speaker: "site", text: body.reply ?? "", ...(body.round ? { round: body.round } : {}), ...(body.in_round ? { in_round: true } : {}) });
    else { failedTurn = `${status}: ${body.error ?? ""}`; report.transcript.push({ speaker: "site (refused)", text: body.error ?? "" }); }
  });

  // What the coach's voice would have said, so that warnings spoken aloud are seen too.
  const spoken = [];
  await page.exposeFunction("__roundSpoke", (text) => { if (text.trim()) spoken.push(text); });
  // The trainee's next words, asked for each time the page starts listening.
  await page.exposeFunction("__roundNextLine", async () => {
    // The reply he is answering must be in the transcript first.
    await waitFor(async () => turns.length >= asked, 30_000, "the last reply to be read", 100);
    if (failedTurn) return null;
    if (done || traineeTurns >= MAX_TURNS) { done = true; return null; }
    log("The trainee is answering");
    const line = await traineeSays(round.trainee, report.transcript);
    // "[END]" stops him, with or without stray marks around it; an empty reply stops the round too.
    const stop = /^\W*\[END\]\W*$/i.test(line);
    if (!line || stop) { done = true; stoppedHimself = stop; return null; }
    traineeTurns++;
    return line;
  });
  await page.addInitScript(fakeSpeech());
  // The voice detector's library is not loaded from its CDN: fakeSpeech stands in for it.
  await page.route(/cdn\.jsdelivr\.net/, (route) => route.fulfill({ contentType: "text/javascript", body: "" }));

  await page.goto(BASE + "/");
  await page.locator("#token").fill(code);
  await page.locator("#signin button").click();
  const groups = page.locator("#choose:not(.gone) #groups");
  await groups.waitFor({ timeout: 15_000 }).catch(() => {});
  check("The invite code signs in and the groups are shown", await groups.isVisible());
  if (!(await groups.isVisible())) return;

  log(`Training on ${round.group}`);
  // A group opens its path (beside the list on a wide screen); training starts from its start button.
  await page.locator(`#groups [data-group="${round.group}"]`).click();
  await page.locator("#start").click();

  // Train until the trainee is done, the site stops the training, or a turn hangs.
  let last = -1, since = Date.now();
  await waitFor(async () => {
    if (done || failedTurn) return true;
    if (!(await page.locator("#choose").getAttribute("class"))?.includes("gone")) return true;   // the site stopped it
    if (turns.length !== last) { last = turns.length; since = Date.now(); }
    if (Date.now() - since > TURN_TIMEOUT_MS) throw new Error(`No turn finished within ${TURN_TIMEOUT_MS / 1000} seconds.`);
    return false;
  }, 60 * 60_000, "the training to end", 500);

  const stoppedBySite = !(await page.locator("#choose").getAttribute("class"))?.includes("gone") && !done;
  const why = stoppedBySite ? (await page.locator("#why-title").textContent().catch(() => "")) : "";
  if (done && !failedTurn) {
    await page.locator("#end").click().catch(() => {});
  }
  // End goes home with "You ended the training", or, after a round the coach coached, to that round's scores.
  await page.locator("#choose:not(.gone), #page h1:text-matches('^(A pass|Not a pass yet)$')").first().waitFor({ timeout: 20_000 }).catch(() => {});
  const roundShown = await page.locator("#page h1").filter({ hasText: /^(A pass|Not a pass yet)$/ }).isVisible().catch(() => false);
  const endedTitle = roundShown ? "the round's scores" : ((await page.locator("#why-title").textContent().catch(() => "")) ?? "");

  // ---- what can be checked without a model
  check("Every turn was answered", !failedTurn && turns.length > 0 && turns.every((t) => t.status === 200 && t.reply.trim()),
    failedTurn ?? (stoppedBySite ? `The site stopped the training: ${why}` : `${turns.length} turns`));
  check("The trainee could finish the round", done && !stoppedBySite,
    stoppedBySite ? `Stopped by the site: ${why}` : `${traineeTurns} trainee turns of at most ${MAX_TURNS}`);
  check("Ending the training shows the right reason", !done || endedTitle.includes("You ended the training") || roundShown, endedTitle);
  // The page speaks a reply in pieces, split at its sentence marks ("607 B.C.E." becomes several),
  // so the reply and what was spoken are compared without those marks and without spaces.
  const bare = (t) => t.replace(/<\/?member>/gi, "").replace(/[*_#`<>\[\]]/g, "").replace(/[.!?…\s]/g, "");
  const heard = bare(spoken.join(" "));
  check("Every reply was spoken", turns.filter((t) => t.reply.trim()).every((t) => heard.includes(bare(t.reply).slice(0, 40))),
    `${spoken.length} pieces spoken`);
  check("The page threw no errors", pageErrors.length === 0, pageErrors.join(" | "));

  const status = await api("GET", "/api/status", code);
  const cost = status.body?.spent_usd?.you_today ?? 0;
  report.cost_usd = cost;
  check("The site recorded what the round cost", status.ok && cost > 0, `$${cost.toFixed(2)}`);
  check("The round stayed within its cap", cost <= CAP, `$${cost.toFixed(2)} of $${CAP.toFixed(2)}`);

  const users = await api("GET", "/api/admin/users", owner);
  const me = users.body?.users?.find?.((u) => u.name === "Site round");
  const sessions = me ? await api("GET", `/api/admin/sessions?user=${encodeURIComponent(me.id)}`, owner) : null;
  const saved = sessions?.body?.sessions?.[0];
  const answered = turns.filter((t) => t.status === 200).length;
  check("The owner's page shows the session with every turn", saved && saved.turns === answered,
    saved ? `${saved.turns} turns saved, ${answered} answered` : "no session found");

  // ---- the round itself, from the copy's log and records
  if (round.practice) for (const c of practiceChecks(logged, Boolean(saved?.card))) check(c.name, c.pass, c.detail);

  // ---- the session as the site kept it: who spoke each line, and the card the coach saved
  const kept = saved ? await api("GET", `/api/admin/session?id=${encodeURIComponent(saved.id)}`, owner) : null;
  if (Array.isArray(kept?.body?.lines)) report.lines = kept.body.lines;
  if (saved?.card) report.card = saved.card;
  report.ended = failedTurn ? `A turn failed (${failedTurn})`
    : stoppedBySite ? `The site stopped the training: ${why}`
    : stoppedHimself ? "The trainee stopped"
    : traineeTurns >= MAX_TURNS ? `The round's ${MAX_TURNS} turns were used`
    : "The trainee agent gave no reply";

  if (!report.transcript.some((l) => l.speaker === "site")) return;
  if (round.statements.length) {
    // ---- what the grader judges
    log("Grading");
    report.graded = await grade([...round.statements, ...everyTurnStatements()], report.transcript);
  }
  if (round.questions.length) {
    // ---- what the trainee says of it afterwards
    log("Asking the trainee about the session");
    report.afterwards = await askAfterwards(round, report.transcript);
  }
}

// ------------------------------------------------------------------ the two agents

async function traineeSays(instructions, transcript) {
  const prompt = `${transcript.length ? "The conversation so far:\n\n" + asHeard(transcript) + "\n\n" : ""}Reply with exactly the words you say aloud next, and nothing else.`;
  const out = await claude(prompt, { model: TRAINEE_MODEL, system: instructions });
  // The page's opening line is sent for him, so his first turn comes after the coach's first reply.
  const label = new RegExp(`^(You${round.name ? "|" + round.name : ""}):\\s*`, "i");
  return out.trim().replace(label, "").replace(/^"|"$/g, "").trim();
}

// The session as the trainee met it: his own lines, and what he heard.
function asHeard(transcript) {
  return transcript.map((l) => (l.speaker === "trainee" ? `You: ${l.text}` : heardLines(HEARD, l.text))).join("\n\n");
}

// A tester's own account of the session, in the same character. It adds no witness to the
// session: whoever reads the report weighs it against what the transcript shows.
async function askAfterwards(round, transcript) {
  const prompt = `The training session is over. This is all of it:

${asHeard(transcript)}

Answer each question below as yourself, from this session alone, in one to three plain sentences. Any habit or mistake you were told to make was for the training: answer these as truly as you can. Where the honest answer is "nothing" or "nowhere", say so. Do not be polite for politeness' sake, and do not invent a complaint.

${round.questions.map((q, i) => `${i + 1}. ${q}`).join("\n")}`;
  const schema = {
    type: "object",
    properties: { answers: { type: "array", items: { type: "object", properties: {
      question: { type: "integer" }, answer: { type: "string" } }, required: ["question", "answer"] } } },
    required: ["answers"],
  };
  let answers;
  try {
    const parsed = JSON.parse(await claude(prompt, { model: TRAINEE_MODEL, system: round.trainee, schema }));
    answers = (parsed.structured_output ?? parsed).answers;
    if (!Array.isArray(answers)) throw new Error(String(parsed.result ?? "no answers").slice(0, 300));
  } catch (error) {
    return [{ question: "All of them", answer: "The trainee's answers could not be read: " + String(error?.message ?? error).slice(0, 300) }];
  }
  return round.questions.map((q, i) => ({ question: q, answer: answers.find((a) => a.question === i + 1)?.answer ?? "Not answered." }));
}

async function grade(statements, transcript) {
  const said = transcript.map((l) => (l.speaker === "trainee" ? `TRAINEE: ${l.text}` : heardLines("SITE", l.text))).join("\n\n");
  const prompt = `You grade one training session on a voice website that coaches Christians in apologetics. Judge only the transcript; the trainee's lines were played by a test agent. The site speaks the member of a practice conversation in a second voice: a line marked "in the member's voice" was spoken in it, and that mark itself was not heard.

For each statement, decide whether the transcript shows it is true. Be strict, and quote the words that decide it.

Statements:
${statements.map((s, i) => `${i + 1}. ${s}`).join("\n")}

Transcript:

${said}`;
  const schema = {
    type: "object",
    properties: { results: { type: "array", items: { type: "object", properties: {
      statement: { type: "integer" }, pass: { type: "boolean" }, why: { type: "string" } }, required: ["statement", "pass", "why"] } } },
    required: ["results"],
  };
  const out = await claude(prompt, { model: GRADER_MODEL, schema });
  let results;
  try {
    const parsed = JSON.parse(out);
    results = (parsed.structured_output ?? parsed).results;
    if (!Array.isArray(results)) throw new Error(parsed.result ?? "no results");
  } catch {
    return [{ statement: statements.join(" / "), pass: false, why: "The grader's answer could not be read: " + out.slice(0, 300) }];
  }
  return statements.map((s, i) => {
    const r = results.find((x) => x.statement === i + 1);
    return { statement: s, pass: Boolean(r?.pass), why: r?.why ?? "Not graded." };
  });
}

function claude(prompt, { model, system, schema }) {
  // No shell is used, on Windows either (claude-cli.mjs), so every argument arrives whole.
  const a = [...CLAUDE.prefix, "-p", "--model", model, "--tools", "", "--no-session-persistence", "--strict-mcp-config"];
  if (system) a.push("--system-prompt", system);
  if (schema) a.push("--output-format", "json", "--json-schema", JSON.stringify(schema));
  return new Promise((ok, no) => {
    // A call that hangs is stopped after five minutes, so that it ends this round and no more.
    const p = spawn(CLAUDE.command, a, { timeout: 5 * 60_000, env: { ...process.env, SITE_TEST_ANTHROPIC_API_KEY: "" } });
    let out = "", err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", no);
    p.on("close", (c) => (c === 0 ? ok(out) : no(new Error(`claude exited ${c}: ${err.slice(0, 400)}`))));
    p.stdin.end(prompt);
  });
}

// ------------------------------------------------------------------ the stand-ins

// The page hears through a voice detector and the site's /api/listen, and speaks through
// speechSynthesis. These stand-ins hand it the trainee's words and record what it says, and
// otherwise behave as a browser does. No sound is made or heard, so the site's hearing models
// are not called: this round tests the coach, and rounds/listening.mjs the listening.
function fakeSpeech() { return `
(() => {
  // He speaks only after the page has spoken.
  let heardSince = false;
  let words = "";
  window.vad = { MicVAD: { async new(options) {
    let live = false;
    return {
      async start() {
        live = true;
        if (!heardSince) return;
        window.__roundNextLine().then((line) => {
          if (!live) return;
          if (line === null) return;                     // he has finished: the test presses End
          live = false;
          heardSince = false;
          words = line;
          options.onSpeechStart();
          options.onSpeechEnd(new Float32Array(1600));
        });
      },
      async pause() { live = false; },
    };
  } } };
  // The site's hearing of that piece: his words, and that he has finished.
  const realFetch = window.fetch.bind(window);
  window.fetch = (url, init) => String(url).includes("/api/listen")
    ? Promise.resolve(new Response(JSON.stringify({ text: words, complete: true }), { status: 200 }))
    : realFetch(url, init);
  if (!window.SpeechSynthesisUtterance) window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  const synth = {
    speak(u) { if ((u.text || "").trim()) heardSince = true; setTimeout(() => { u.onstart && u.onstart(); window.__roundSpoke(u.text || ""); u.onend && u.onend(); }, 0); },
    cancel() {}, pause() {}, resume() {},
    getVoices() { return []; },
    speaking: false, pending: false,
  };
  Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
})();
`; }

// ------------------------------------------------------------------ helpers

function readRound(file) {
  const round = parseRound(readFileSync(file, "utf8"));
  const lacks = roundProblems(round);
  if (lacks.length) fail(`${file} needs ${lacks.join(", ")}.`);
  return round;
}

// The commit the copy was built from, so that a report says what it tested.
function commit() {
  const out = spawnSync("git", ["-C", SITE, "rev-parse", "HEAD"], { encoding: "utf8" });
  return out.status === 0 ? out.stdout.trim() : "";
}

// What a turn came to. A turn that began is answered as a stream of events, and the one that ends
// it carries the reply whole with its status; a turn refused before it began is plain JSON.
async function turnBody(res) {
  const text = await res.text().catch(() => "");
  if (!(res.headers()["content-type"] ?? "").startsWith("text/event-stream")) {
    try { return JSON.parse(text); } catch { return {}; }
  }
  for (const event of text.split("\n\n").reverse()) {
    if (!event.startsWith("data: ")) continue;
    const body = JSON.parse(event.slice(6));
    if (body.end) return body.end;
  }
  return { status: 0, error: "The reply broke off before its end." };
}

async function api(method, path, token, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { authorization: "Bearer " + token, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => null);
  return { ok: Boolean(res?.ok), status: res?.status ?? 0, body: res ? await res.json().catch(() => ({})) : {} };
}

// The coach bridge, on the port after the copy's, running the same Claude Code as the trainee.
function startBridge() {
  const env = { ...process.env, COACH_BRIDGE_PORT: String(PORT + 1) };
  if (!CLAUDE.prefix.length && existsSync(CLAUDE.command)) env.CLAUDE_BIN = CLAUDE.command;
  const p = spawn(process.execPath, [join(SITE, "local", "coach-bridge.mjs")], { cwd: SITE, env, stdio: ["ignore", "pipe", "pipe"], detached: process.platform !== "win32" });
  let log = "";
  const keep = (d) => { log = (log + d).slice(-4000); };
  p.stdout.on("data", keep);
  p.stderr.on("data", keep);
  p.log = () => log;
  return p;
}

function startServer(a) {
  const p = spawn(process.execPath, a, { cwd: SITE, stdio: ["ignore", "pipe", "pipe"], detached: process.platform !== "win32" });
  let log = "";
  const keep = (d) => { log = (log + d).slice(-4000); };
  p.stdout.on("data", keep);
  p.stderr.on("data", keep);
  p.stdout.on("data", timings());
  // Wrangler prints the Worker's log lines; each stream gets its own reader, so no line is split between them.
  p.stdout.on("data", turnLogReader((t) => logged.push(t)));
  p.stderr.on("data", turnLogReader((t) => logged.push(t)));
  p.log = () => log;
  return p;
}

// The site logs one JSON line a turn (src/index.ts). Its thinking setting and timings go into the
// report; nothing that was said is in that line.
function timings() {
  let rest = "";
  return (d) => {
    const lines = (rest + d).split("\n");
    rest = lines.pop();
    for (const line of lines) {
      const at = line.indexOf('{"event":"turn');
      if (at < 0) continue;
      try {
        const t = JSON.parse(line.slice(at));
        report.timing.push({ in_round: t.in_round, round: t.round, thinking: t.thinking, first_word_ms: t.first_word_ms, ms: t.ms, cost_usd: t.cost_usd });
      } catch { /* a line cut short; that turn's timing is left out */ }
    }
  };
}

function stopServer(p) {
  return new Promise((done) => {
    if (p.exitCode !== null) return done();
    p.on("close", () => done());
    setTimeout(done, 10_000);
    try {
      if (process.platform === "win32") spawn("taskkill", ["/pid", String(p.pid), "/T", "/F"], { stdio: "ignore" });
      else process.kill(-p.pid, "SIGTERM");
    } catch { done(); }
  });
}

function sh(a) {
  return new Promise((ok, no) => {
    const p = spawn(process.execPath, a, { cwd: SITE });
    let err = "";
    p.stdout.on("data", () => {});
    p.stderr.on("data", (d) => (err += d));
    p.on("close", (c) => (c === 0 ? ok() : no(new Error(`wrangler ${a.slice(1, 3).join(" ")} failed: ${err.slice(-400)}`))));
  });
}

function shOut(a) {
  return new Promise((ok, no) => {
    const p = spawn(process.execPath, a, { cwd: SITE });
    let out = "", err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("close", (c) => (c === 0 ? ok(out) : no(new Error(`wrangler ${a.slice(1, 3).join(" ")} failed: ${err.slice(-400)}`))));
  });
}

async function waitFor(test, ms, what, every = 1000, from = server) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await test()) return;
    await new Promise((r) => setTimeout(r, every));
  }
  throw new Error(`Gave up waiting for ${what}.` + (from?.log ? "\n" + from.log().slice(-1500) : ""));
}

function parseArgs(list) {
  const out = {};
  for (let i = 0; i < list.length; i++) {
    if (!list[i].startsWith("--")) continue;
    const name = list[i].slice(2);
    if (list[i + 1] === undefined || list[i + 1].startsWith("--")) out[name] = true;
    else out[name] = list[++i];
  }
  return out;
}

function fail(message) {
  console.error(message);
  process.exit(2);
}

function finish() {
  const all = [...report.checks, ...report.graded];
  report.pass = all.length > 0 && all.every((c) => c.pass);
  // The cost is read once training has ended; a round that broke off before that never read it.
  const cost = report.cost_usd === undefined ? "cost not read" : `cost $${report.cost_usd.toFixed(2)} of a $${CAP.toFixed(2)} cap`;
  // One line that says what happened, for the release's summary.
  const wait = waits(logged);
  report.summary = `${report.trainee || report.round}, \`${report.group}\`: ${report.transcript.filter((l) => l.speaker === "site").length} replies, ${cost}. `
    + `${report.ended ?? "The round did not run to its end"}. `
    + `Script checks: ${report.checks.filter((c) => c.pass).length} of ${report.checks.length} passed.`
    + (wait ? ` ${wait}` : "");
  if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 2));
  const mark = (p) => (p ? "✅" : "❌");
  const lines = round.tester
    ? [`## Tester round: ${report.round}`, "", report.summary, "", "Read afterwards, not graded: nothing below passes or fails a release.", ""]
    : [`## Site round: ${report.round}`, "", `${report.pass ? "Passed" : "Failed"}. Group \`${report.group}\`, ${cost}.`, ""];
  lines.push(
    "**The site**",
    "",
    ...report.checks.map((c) => `- ${mark(c.pass)} ${c.name}${c.detail ? ` (${c.detail.replace(/\n/g, " ").slice(0, 300)})` : ""}`),
    "",
  );
  if (wait) lines.push("**How long he waited**", "", wait, "");
  if (report.graded.length) lines.push("**The grader**", "", ...report.graded.map((g) => `- ${mark(g.pass)} ${g.statement}<br>${g.why.replace(/\n/g, " ")}`), "");
  if (report.timing.length) {
    const thinking = [...new Set(report.timing.map((t) => t.thinking))].join(", ");
    const words = report.timing.map((t) => t.first_word_ms ?? "none").join(", ");
    lines.push("**Timing**", "", `Coach thinking: ${thinking}. First word, each turn (ms): ${words}.`, "");
  }
  if (report.afterwards?.length) lines.push("**The trainee, afterwards**", "", ...report.afterwards.map((a) => `- ${a.question}<br>${a.answer.replace(/\n/g, " ")}`), "");
  console.log(lines.join("\n"));
  process.exit(report.pass ? 0 : 1);
}
