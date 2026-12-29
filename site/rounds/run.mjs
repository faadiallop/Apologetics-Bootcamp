import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, realpathSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { everyTurnStatements, parseRound, roundProblems } from "./round-file.mjs";
import { askClaude, claudeCommand } from "./claude-cli.mjs";
import { coachingWaits, figures, figuresReport, practiceChecks, turnLogReader, waits } from "./turn-log.mjs";
import { practiceShapeChecks } from "./practice-shape.mjs";
import { gradeTranscript } from "./grade.mjs";
import { groupMaterial } from "./group-material.mjs";
import { heardTranscript, talkMs } from "./heard.mjs";
import { chance, fillPractice, membersOf, pickTopic, playAs, sitePicked, topicAndMember, topicsOffered, withMember } from "./practice-sample.mjs";
import { saysEnd, unheardReply, withoutSentenceMarks } from "./reply-marks.mjs";
import { coachStepsReport } from "./coach-steps.mjs";
import { roundCost } from "./round-cost.mjs";
import { breakLine, closedBySite, comeBack, goHome, howEnded, leftRightly, readSittings } from "./come-back.mjs";
import { keepLog, waitFor as waitOn } from "./wait-for.mjs";
import { checkCoach, coachNamed, coachSaid } from "../src/coach-name.mjs";
import { KEEPS_ASKING_MS } from "../scripts/fetch-rules.mjs";

const SITE = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = parseArgs(process.argv.slice(2));
const ROUND = resolve(SITE, args.round ?? "rounds/short-round.md");
const OUT = args.out ? resolve(args.out) : null;
const TRAINEE_MODEL = args["trainee-model"] ?? "sonnet";
const GRADER_MODEL = args["grader-model"] ?? "opus";
const PORT = Number(args.port ?? 8799);
const BASE = `http://127.0.0.1:${PORT}`;
const BRIDGE = `http://127.0.0.1:${PORT + 1}`;
const TURN_TIMEOUT_MS = 180_000;
// Wrangler is run by Node directly, not through npx or a shell, so that stopping it stops the
// server under it too, on Windows as well, and paths with spaces need no quoting.
const WRANGLER = join(SITE, "node_modules", "wrangler", "bin", "wrangler.js");
const log = (m) => console.error(`[round] ${m}`);

let CLAUDE;
try { CLAUDE = claudeCommand(); } catch (error) { fail(error.message); }

const round = readRound(ROUND);
// A practice round can be pointed at any group and topic: --group islam --topic paul; --topic random to
// pick one of the topics the page offers; or --topic any to start through the page's Any topic, so that
// the site picks (rounds/practice-sample.md). --topic crucifixion@Ahmadi names the kind of member too.
if (typeof args.group === "string") round.group = args.group;
const { topic: askedTopic, member: askedMember } = topicAndMember(typeof args.topic === "string" ? args.topic : "");
if (askedTopic) round.practiceTopic = askedTopic;
const CAP = Number(args.cap ?? round.cap ?? 1);
if (!(CAP > 0 && CAP <= 5)) fail("--cap must be more than 0 and at most 5 (US dollars).");
const MAX_TURNS = Number(args.turns ?? round.turns);
const HEARD = round.tester ? "You hear" : "Coach";
// The coach of this round: the one named (--coach haiku:low), or else the setting's for the round's mode (coach.json).
// A name or setting that can't be asked stops the round before anything starts.
let COACH;
try {
  COACH = args.coach !== undefined ? coachNamed(args.coach)
    : checkCoach(JSON.parse(readFileSync(join(SITE, "coach.json"), "utf8"))[round.practiceTopic ? "practice" : "training"]);
} catch (error) { fail(error.message); }
log(`Coach: ${coachSaid(COACH)}`);

const report = {
  round: ROUND.startsWith(SITE) ? ROUND.slice(SITE.length + 1).replaceAll("\\", "/") : ROUND,
  kind: round.tester ? "tester" : "graded", trainee: round.name, commit: commit(),
  group: round.group, ...(round.practiceTopic ? { topic: withMember(round.practiceTopic, askedMember) } : {}),
  coach: coachSaid(COACH), cap_usd: CAP, checks: [], graded: [], transcript: [], timing: [],
};
const logged = [];
// The coachings the site made ready, each apart from any turn.
const made = [];
const check = (name, pass, detail = "") => { report.checks.push({ name, pass: Boolean(pass), detail }); };

// By the folder's long name: on Windows the copy stops when a file is written beside its config while it runs, if the
// temp folder goes by a short one such as NAME~1.
const work = realpathSync.native(mkdtempSync(join(tmpdir(), "site-round-")));
let server = null, browser = null, bridge = null;
try {
  await run();
} catch (error) {
  check("The round ran to its end", false, String(error?.message ?? error));
} finally {
  await browser?.close().catch(() => {});
  if (server) await stopServer(server);
  if (bridge) await stopServer(bridge);
  try { rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); } catch {}
}
finish();

async function run() {
  if (await fetch(BASE + "/").catch(() => null)) throw new Error(`Something is already serving ${BASE}; stop it, or pass --port.`);
  const owner = randomBytes(24).toString("hex");
  // Wrangler reads secrets from a .dev.vars beside its config, so the copy gets a config of its
  // own in the temp folder, pointing back at the site's code. The site's own .dev.vars is untouched.
  const config = JSON.parse(readFileSync(join(SITE, "wrangler.jsonc"), "utf8").replace(/^\s*\/\/.*$/gm, ""));
  delete config.$schema;
  delete config.triggers;
  // The rounds speak in the browser's voice, so their copy goes without the new voice's 67 MB.
  config.build.command = config.build.command.replace(" && node scripts/fetch-voice.mjs", "");
  config.main = join(SITE, config.main);
  config.assets = { ...config.assets, directory: join(SITE, config.assets.directory) };
  const configFile = join(work, "wrangler.json");
  writeFileSync(configFile, JSON.stringify(config, null, 2));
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
    COACH_ENGINE: "claude-code", COACH_BRIDGE_URL: BRIDGE, ...(args.coach !== undefined ? { COACH: args.coach } : {}) };
  log("Starting the coach bridge");
  bridge = startBridge();
  await waitFor(async () => (await fetch(BRIDGE + "/").catch(() => null))?.ok, 60_000, "the coach bridge to start", 500, bridge);
  server = startServer([WRANGLER, "dev", "--local", "--ip", "127.0.0.1", "--port", String(PORT), "--persist-to", state,
    "--config", configFile, "--var", ...Object.entries(vars).map(([k, v]) => `${k}:${v}`)]);
  // It fetches its rules as it starts, and asks again where GitHub refuses them.
  log("Starting the site");
  await waitFor(async () => (await fetch(BASE + "/").catch(() => null))?.ok, KEEPS_ASKING_MS + 120_000, "the local site to start");

  const invited = await api("POST", "/api/admin/users", owner, { name: "Site round" });
  check("The owner can invite a trainee", invited.ok && invited.body.code, `status ${invited.status}`);
  if (!invited.body.code) return;
  const code = invited.body.code;

  const traineeId = async () => (await api("GET", "/api/admin/users", owner)).body?.users?.find?.((u) => u.name === "Site round")?.id;
  const writeIn = async (file, statements) => {
    const sql = join(work, file);
    writeFileSync(sql, statements);
    await sh([WRANGLER, "d1", "execute", "bootcamp-site", "--config", configFile, "--local", "--persist-to", state, `--file=${sql}`]);
  };

  if (round.card) {
    const id = await traineeId();
    if (!id) throw new Error("The invited trainee was not listed, so his card could not be put in.");
    const quote = (t) => `'${String(t).replaceAll("'", "''")}'`;
    await writeIn("card.sql", `INSERT INTO cards (session_id, user_id, grp, body, saved_at) VALUES `
      + `('earlier-session', ${quote(id)}, ${quote(round.group)}, ${quote(round.card)}, ${Date.now() - 86_400_000});\n`);
    log("His card is in the copy's database");
  }

  // Loaded only now, so that all that is checked before this needs no browser.
  const { chromium } = await import("playwright");
  log("Opening the browser");
  browser = await chromium.launch({ headless: !args.headed });
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));

  const turns = [];
  let asked = 0;
  let offered = [];
  page.on("request", (req) => { if (req.url().endsWith("/api/turn")) asked++; });
  let traineeTurns = 0, done = false, failedTurn = null, stoppedHimself = false, repliedAt = Date.now();
  // The page's words where the site has closed the sitting by itself, and whether a practice reached its coaching.
  let closedAs = null, coached = false;
  // The turns this sitting may take, and how the sitting before it ended.
  let limit = MAX_TURNS;
  const before = [];
  const thisSitting = () => ({ closed: closedAs !== null, coached, stopped: stoppedHimself, turns: traineeTurns, limit });
  page.on("response", async (res) => {
    if (!res.url().endsWith("/api/turn")) return;
    const sent = res.request().postDataJSON()?.text ?? "";
    const body = await turnBody(res);
    const status = body.status ?? res.status();
    log(`Turn ${turns.length + 1}: ${status}`);
    repliedAt = Date.now();
    turns.push({ status, sent, reply: body.reply ?? "", error: body.error ?? "", reason: body.reason ?? "", practiceEnd: body.practice_end });
    if (sent) report.transcript.push({ speaker: "trainee", text: sent });
    if (status === 200)
      report.transcript.push({ speaker: "site", text: body.reply ?? "", ...(body.round ? { round: body.round } : {}), ...(body.in_round ? { in_round: true } : {}) });
    else { failedTurn = `${status}: ${body.error ?? ""}`; report.transcript.push({ speaker: "site (refused)", text: body.error ?? "" }); }
  });

  const spoken = [];
  await page.exposeFunction("__roundSpoke", (text) => { if (text.trim()) spoken.push(text); });
  await page.exposeFunction("__roundNextLine", async () => {
    await waitFor(async () => turns.length >= asked, 30_000, "the last reply to be read", 100);
    if (failedTurn) return null;
    if (done || traineeTurns >= limit) { done = true; return null; }
    log("The trainee is answering");
    const line = await traineeSays(round.trainee, report.transcript);
    if (saysEnd(line)) { done = true; stoppedHimself = Boolean(line); return null; }
    traineeTurns++;
    // The site makes a practice's coaching while the trainee hears the member and answers him. A line sent the moment it was
    // written left it some four seconds of the twelve or so that a person takes, and its wait came out so much too long.
    if (round.practiceTopic) await new Promise((r) => setTimeout(r, repliedAt + talkMs(turns.at(-1)?.reply ?? "", line) - Date.now()));
    return line;
  });
  await page.addInitScript(fakeSpeech());
  if (askedMember) await playAs(page, askedMember);
  await page.route(/cdn\.jsdelivr\.net/, (route) => route.fulfill({ contentType: "text/javascript", body: "" }));

  await page.goto(BASE + "/");
  await page.locator("#token").fill(code);
  await page.locator("#signin button").click();
  const side = page.locator(`#welcome [data-side="${round.practiceTopic ? "practice" : "train"}"]`);
  await side.waitFor({ timeout: 15_000 }).catch(() => {});
  if (await side.isVisible()) await side.click();
  const groups = page.locator("#choose:not(.gone) #groups");
  await groups.waitFor({ timeout: 15_000 }).catch(() => {});
  check("The invite code signs in and the groups are shown", await groups.isVisible());
  if (!(await groups.isVisible())) return;

  if (round.practiceTopic) {
    await page.locator(`#groups [data-group="${round.group}"]`).click();
    offered = await topicsOffered(page);
    report.offered = offered.map((t) => t.id);
    check("The page offers the group's topics", offered.length > 0, offered.length ? `${offered.length} topics` : "none came in 15 seconds");
    if (!offered.length) return;
    const members = membersOf(readFileSync(join(SITE, "public", "index.html"), "utf8"))[round.group] ?? round.group;
    Object.assign(round, fillPractice(round, { members }));
    if (round.practiceTopic === "any") {
      // The site picks the topic; it is read from the saved session once the conversation is over.
      log(`Practice on ${round.group}: Any topic`);
    } else {
      const topic = round.practiceTopic === "random" ? pickTopic(offered, chance(round.group)) : offered.find((t) => t.id === round.practiceTopic);
      check("The practice topic is one the page offers", Boolean(topic),
        topic ? `${topic.id}, of ${offered.length}` : `${round.practiceTopic}, not among: ${offered.map((t) => t.id).join(", ") || "none"}`);
      if (!topic) return;
      round.practiceTopic = topic.id;
      report.topic = withMember(topic.id, askedMember);
      Object.assign(round, fillPractice(round, { topicName: topic.name }));
      log(`Practice on ${round.group}: ${report.topic}`);
    }
    await page.locator(`#choose:not(.gone) input[name="topic"][value="${round.practiceTopic}"]`).check();
    await page.locator("#start-practice").click();
  } else {
    log(`Training on ${round.group}`);
    await page.locator(`#groups [data-group="${round.group}"]`).click();
    await page.locator("#start").click();
  }

  const untilTheEnd = async () => {
    let last = -1, since = Date.now();
    await waitFor(async () => {
      if (done || failedTurn) return true;
      if (round.practiceTopic && (await page.locator("#coaching").isVisible())) { done = coached = true; return true; }
      if (turns.length >= asked && (await closedBySite(page))) { closedAs = await page.locator("#live-head").innerText(); done = true; return true; }
      if (!(await page.locator("#choose").getAttribute("class"))?.includes("gone")) return true;
      if (turns.length !== last) { last = turns.length; since = Date.now(); }
      if (Date.now() - since > TURN_TIMEOUT_MS) throw new Error(`No turn finished within ${TURN_TIMEOUT_MS / 1000} seconds.`);
      return false;
    }, 60 * 60_000, "the training to end", 500);
  };
  await untilTheEnd();

  if (round.comesBack && !round.practiceTopic && done && !failedTurn) {
    const userId = await traineeId();
    if (!userId) throw new Error("The invited trainee was not listed, so his days could not be set back.");
    log("He goes home, and comes back the next day");
    const today = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    await comeBack(page, { base: BASE, group: round.group, userId, today, setBack: async (statements) => {
      await writeIn("back.sql", statements);
      report.transcript.push(breakLine(round.name));
      before.push(thisSitting());
      traineeTurns = 0;
      limit = round.comesBack;
      done = false;
      stoppedHimself = false;
      closedAs = null;
    } });
    await page.locator("#choose.gone").waitFor({ state: "attached", timeout: 20_000 });
    await untilTheEnd();
  }

  report.coachSteps = await fetch(BRIDGE + "/trace").then((r) => r.json()).catch(() => null);
  const stoppedBySite = !(await page.locator("#choose").getAttribute("class"))?.includes("gone") && !done;
  const why = stoppedBySite ? (await page.locator("#why-title").textContent().catch(() => "")) : "";
  if (done && !failedTurn && !round.practiceTopic) await goHome(page).catch(() => {});
  if (!round.practiceTopic)
    await page.locator("#choose:not(.gone), #page h1:text-matches('^(A pass|Not a pass yet)$'), #pane h2:text-matches('^(A pass|Not a pass yet)$')").first().waitFor({ timeout: 20_000 }).catch(() => {});
  const roundShown = await page.locator("#page h1, #pane h2").filter({ hasText: /^(A pass|Not a pass yet)$/ }).first().isVisible().catch(() => false);
  const left = leftRightly({ closedAs, scores: roundShown, home: await page.locator("#choose:not(.gone)").isVisible().catch(() => false),
    why: (await page.locator("#why-title").textContent().catch(() => "")) ?? "" });

  check("Every turn was answered", !failedTurn && turns.length > 0 && turns.every((t) => t.status === 200 && t.reply.trim()),
    failedTurn ?? (stoppedBySite ? `The site stopped the training: ${why}` : `${turns.length} turns`));
  check("The trainee could finish the round", done && !stoppedBySite,
    stoppedBySite ? `Stopped by the site: ${why}` : `${before.reduce((sum, s) => sum + s.turns, traineeTurns)} trainee turns of at most ${MAX_TURNS}${round.comesBack ? ` and then ${round.comesBack}` : ""}`);
  if (round.practiceTopic) {
    const items = await page.locator("#coaching .coaching-item").count();
    const start = (await page.locator("#coaching .btn.primary").allTextContents()).join(" | ");
    check("The coaching screen shows its three items and Start this practice", items === 3 && start.includes("Start this practice"), `${items} items; primary: ${start || "none"}`);
  } else check("Ending the training shows the right reason", !done || left.pass, left.detail);
  // Each reply as the page's own voice says it (public/index.html, spokenForm), asked of the page itself.
  const replies = turns.map((t) => t.reply);
  const forms = await page.evaluate((rs) => rs.map((r) => window.spokenForm(r)), replies).catch(() => replies);
  const unheard = unheardReply(replies, spoken, (r) => forms[replies.indexOf(r)] ?? r);
  check("Every reply was spoken", !unheard, `${spoken.length} pieces spoken` +
    (unheard ? `; turn ${unheard.turn} was not heard as it opens: "${unheard.reply.replace(/\s+/g, " ").slice(0, 200)}"` : ""));
  check("The page threw no errors", pageErrors.length === 0, pageErrors.join(" | "));

  const users = await api("GET", "/api/admin/users", owner);
  const me = users.body?.users?.find?.((u) => u.name === "Site round");
  const sessions = me ? await api("GET", `/api/admin/sessions?user=${encodeURIComponent(me.id)}`, owner) : null;
  const cost = roundCost(sessions?.body?.sessions);
  report.cost_usd = cost;
  check("The site recorded what the round cost", Boolean(sessions?.ok) && cost > 0, `$${cost.toFixed(2)}`);
  check("The round stayed within its cap", cost <= CAP, `$${cost.toFixed(2)} of $${CAP.toFixed(2)}`);
  const answered = turns.filter((t) => t.status === 200).length;
  const sittings = await readSittings({
    sessions: sessions?.body?.sessions, answered, comesBack: round.practiceTopic ? 0 : round.comesBack,
    closed: round.practiceTopic ? [] : [...before, thisSitting()].map((s) => s.closed),
    linesOf: async (id) => (await api("GET", `/api/admin/session?id=${encodeURIComponent(id)}`, owner)).body?.lines,
  });
  for (const c of sittings.checks) check(c.name, c.pass, c.detail);

  if (round.practice) for (const c of practiceChecks(logged, Boolean(sittings.card))) check(c.name, c.pass, c.detail);
  if (round.practiceTopic) for (const c of practiceShapeChecks(turns)) check(c.name, c.pass, c.detail);
  if (round.practiceTopic) {
    const ended = logged.find((t) => t.round === "ended: practice");
    check("The coach marked the practice conversation's end", Boolean(ended), ended ? "" : `turns: ${logged.map((t) => t.round ?? "-").join(", ")}`);
    const cards = await api("GET", "/api/cards", code);
    check("Practice saved nothing to the card", !sittings.card && cards.ok && cards.body?.groups?.[round.group] === null,
      sittings.card ? "the session has a card" : `the group on the cards endpoint: ${JSON.stringify(cards.body?.groups?.[round.group] ?? null)}`);
  }

  if (sittings.lines.length) report.lines = sittings.lines;
  if (sittings.card) report.card = sittings.card;
  report.ended = failedTurn ? `A turn failed (${failedTurn})`
    : stoppedBySite ? `The site stopped the training: ${why}`
    : howEnded([...before, thisSitting()]);

  if (!report.transcript.some((l) => l.speaker === "site")) return;
  if (round.practiceTopic === "any") {
    // Read straight from the copy's database: the owner's session view leaves out the site's notes.
    let picked = null, why = "";
    try {
      const out = await shOut([WRANGLER, "d1", "execute", "bootcamp-site", "--config", configFile, "--local", "--persist-to", state,
        "--json", "--command", "SELECT id, state FROM sessions"]);
      picked = sitePicked(JSON.parse(out)?.[0]?.results ?? [], offered);
    } catch (error) { why = String(error?.message ?? error).slice(0, 200); }
    check("Any topic started the practice on one of the group's topics", Boolean(picked),
      picked ? `the site picked ${picked.id}` : why || "no practice session names one of the topics offered");
    if (!picked) return;
    report.topic = `any → ${withMember(picked.id, askedMember)}`;
    Object.assign(round, fillPractice(round, { topicName: picked.name }));
  }
  if (round.statements.length) {
    log("Grading");
    report.graded = await grade([...round.statements, ...everyTurnStatements()], report.transcript);
  }
  if (round.questions.length) {
    log("Asking the trainee about the session");
    report.afterwards = await askAfterwards(round, report.transcript);
  }
}

async function traineeSays(instructions, transcript) {
  const prompt = `${transcript.length ? "The conversation so far:\n\n" + asHeard(transcript) + "\n\n" : ""}Reply with exactly the words you say aloud next, and nothing else.`;
  const out = await claude(prompt, { model: TRAINEE_MODEL, system: instructions });
  const label = new RegExp(`^(You${round.name ? "|" + round.name : ""}):\\s*`, "i");
  return out.trim().replace(label, "").replace(/^"|"$/g, "").trim();
}

function asHeard(transcript) {
  return heardTranscript(transcript, "You", HEARD);
}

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
  return gradeTranscript(statements, transcript, (prompt, schema) => claude(prompt, { model: GRADER_MODEL, schema }),
    round.material ? groupMaterial(round.group, round.topicName) : "");
}

function claude(prompt, options) {
  return askClaude(CLAUDE, prompt, { ...options, spent: (usd) => { report.agents_usd = (report.agents_usd ?? 0) + usd; } });
}

function fakeSpeech() { return `
(() => {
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
          if (line === null) return;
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

function readRound(file) {
  const round = parseRound(readFileSync(file, "utf8"));
  const lacks = roundProblems(round);
  if (lacks.length) fail(`${file} needs ${lacks.join(", ")}.`);
  return round;
}

function commit() {
  const out = spawnSync("git", ["-C", SITE, "rev-parse", "HEAD"], { encoding: "utf8" });
  return out.status === 0 ? out.stdout.trim() : "";
}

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

function startBridge() {
  const env = { ...process.env, COACH_BRIDGE_PORT: String(PORT + 1) };
  if (!CLAUDE.prefix.length && existsSync(CLAUDE.command)) env.CLAUDE_BIN = CLAUDE.command;
  return keepLog(spawn(process.execPath, [join(SITE, "local", "coach-bridge.mjs")], { cwd: SITE, env, stdio: ["ignore", "pipe", "pipe"], detached: process.platform !== "win32" }));
}

function startServer(a) {
  const p = keepLog(spawn(process.execPath, a, { cwd: SITE, stdio: ["ignore", "pipe", "pipe"], detached: process.platform !== "win32" }));
  p.stdout.on("data", timings());
  for (const out of [p.stdout, p.stderr]) {
    out.on("data", turnLogReader((t) => logged.push(t)));
    out.on("data", turnLogReader((t) => made.push(t), '{"event":"coaching made ready'));
  }
  return p;
}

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
        report.timing.push({ in_round: t.in_round, round: t.round, first_word_ms: t.first_word_ms, first_sentence_ms: t.first_sentence_ms, coaching_ms: t.coaching_ms, ms: t.ms, cost_usd: t.cost_usd });
      } catch {}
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

function waitFor(test, ms, what, every, program = server) {
  return waitOn(test, ms, what, every, program);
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
  report.figures = figures(logged, made);
  const cost = report.cost_usd === undefined ? "cost not read" : `cost $${report.cost_usd.toFixed(2)} of a $${CAP.toFixed(2)} cap`;
  // What the trainee and the grader used, beside the site's own cost.
  const agents = report.agents_usd === undefined ? "" : `the trainee and the grader used $${report.agents_usd.toFixed(2)} more`;
  const wait = waits(logged);
  report.summary = `${report.trainee || report.round}, \`${report.group}\`${report.topic ? `, topic \`${report.topic}\`` : ""}: ${report.transcript.filter((l) => l.speaker === "site").length} replies, ${cost}${agents ? `; ${agents}` : ""}. `
    + `${report.ended ?? "The round did not run to its end"}. `
    + `Script checks: ${report.checks.filter((c) => c.pass).length} of ${report.checks.length} passed.`
    + (wait ? ` ${wait}` : "");
  if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 2));
  const mark = (p) => (p ? "✅" : "❌");
  const lines = round.tester
    ? [`## Tester round: ${report.round}`, "", report.summary, "", "Read afterwards, not graded: nothing below passes or fails a release.", ""]
    : [`## Site round: ${report.round}`, "", `${report.pass ? "Passed" : "Failed"}. Group \`${report.group}\`${report.topic ? `, topic \`${report.topic}\`` : ""}, ${cost}${agents ? `; ${agents}` : ""}.`, ""];
  lines.push("**The coach**", "", ...figuresReport(report), "");
  if (report.topic && !report.pass && !round.tester) {
    const again = report.topic.startsWith("any") ? withMember("any", askedMember) : report.topic;
    lines.push(`To run it again${again.startsWith("any") ? " through Any topic" : " on the same topic"}: \`node rounds/run.mjs --round ${report.round} --group ${report.group} --topic '${again}'${args.coach !== undefined ? ` --coach ${args.coach}` : ""}\`.`, "");
  }
  lines.push(
    "**The site**",
    "",
    // A failure's words are given whole, up to 2,000 characters: a program that ended says why in the last of them.
    ...report.checks.map((c) => `- ${mark(c.pass)} ${c.name}${c.detail ? ` (${c.detail.replace(/\s+/g, " ").slice(0, c.pass ? 300 : 2000)})` : ""}`),
    "",
  );
  if (wait) lines.push("**How long he waited**", "", wait, "");
  if (report.graded.length) lines.push("**The grader**", "", ...report.graded.map((g) => `- ${mark(g.pass)} ${g.statement}<br>${g.why.replace(/\n/g, " ")}`), "");
  if (report.timing.length) {
    const words = report.timing.map((t) => t.first_word_ms ?? "none").join(", ");
    lines.push("**Timing**", "", `First word, each turn (ms): ${words}.`, "", ...coachingWaits(report.timing));
    if (round.practiceTopic && report.timing.some((t) => typeof t.coaching_ms === "number"))
      lines.push("The trainee took as long as a person does to hear each reply and answer it. Up to Dec 25, 2026 he answered at once, so a coaching wait from before then is longer than a trainee's was, and is not to be held against this one.", "");
  }
  if (report.coachSteps !== undefined) lines.push("**The coach's steps**", "", ...coachStepsReport(report.coachSteps), "");
  if (report.afterwards?.length) lines.push("**The trainee, afterwards**", "", ...report.afterwards.map((a) => `- ${a.question}<br>${a.answer.replace(/\n/g, " ")}`), "");
  console.log(lines.join("\n"));
  process.exit(report.pass ? 0 : 1);
}
