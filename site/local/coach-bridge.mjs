import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve as resolvePath } from "node:path";
import { fileURLToPath } from "node:url";
import { askClaudeCode, askFit, findAnswer } from "./point-check.mjs";
import { CLAIM_REPLIES, END_REPLIES, answerReply, backReply, endFrom, hintsIn, judgeAnswer, judgeClaim, judgeEnd, judgeFit, leadUp, newEnding, outcomeOf, rowClaim } from "../src/ending-parts.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.COACH_BRIDGE_PORT || 8788);
const SELF = `http://127.0.0.1:${PORT}`;
// Claude Code keeps each session under a folder named for the folder it runs in, so all of the
// coach's sessions are kept together, away from the repo's, and none of the repo's CLAUDE.md is read.
const WORK = join(tmpdir(), "bootcamp-coach");
mkdirSync(WORK, { recursive: true });
const PREFIX = "mcp__coach__";

export function findClaude() {
  for (const p of [process.env.CLAUDE_BIN, process.env.CLAUDE_CODE_EXECPATH]) if (p && existsSync(p)) return p;
  const where = spawnSync(process.platform === "win32" ? "where" : "which", ["claude"], { encoding: "utf8" });
  const onPath = where.status === 0 && where.stdout.split(/\r?\n/).find((l) => l.trim() && !l.endsWith(".cmd") && !l.endsWith(".ps1"));
  if (onPath) return onPath.trim();
  const found = [];
  const look = (dir, depth) => {
    if (depth > 4 || !existsSync(dir)) return;
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (name === "claude.exe") found.push(p);
      else if (depth < 4 && statSync(p, { throwIfNoEntry: false })?.isDirectory()) look(p, depth + 1);
    }
  };
  if (process.env.LOCALAPPDATA) look(join(process.env.LOCALAPPDATA, "Claude-Data"), 0);
  found.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  return found[0] ?? null;
}

const CLAUDE = findClaude();

const claudeSessionBySiteSession = new Map();
const spoken = new Map();
// Each run's ending (src/ending-parts.mjs): the check's request the site built, with places for the answer and the
// conversation, the site's answers, the conversation's lines, the state of the ending's parts, what the check found
// once asked, and how to end the run once an end is taken.
const endings = new Map();
// The coach's own words in a text: what is left outside the member's marks.
const coachWords = (text) => /\p{L}/u.test(text.replace(/<member>[\s\S]*?(<\/member>|$)/g, ""));
// The record of what the coach did and what the site answered, in the order it happened, for each round's
// report (rounds/coach-steps.mjs). Practice rounds of Dec 21, 2026 failed at the end of a practice in ways no
// report could show, since none kept the coach's tool calls; GET /trace gives this record.
const traces = [];
const TRACE_LIMIT = 4000;
function trace(run, kind, fields = {}) {
  traces.push({ at: Date.now(), run: String(run).slice(0, 8), kind, ...fields });
  if (traces.length > TRACE_LIMIT) traces.splice(0, traces.length - TRACE_LIMIT);
}
const clip = (text, n = 120) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, n);

function contentText(content) {
  return typeof content === "string" ? content : content.map((b) => (b.type === "text" ? b.text : "")).join("\n");
}

// The coach of a practice is given the trainee's replies, and the member is not (src/materials.ts, Part). So the session
// that is resumed line by line is the member's alone: the coach begins one of his own from the conversation, and it is
// never resumed. Where no session is gone on in, the earlier turns are written as one of Claude Code's own transcripts,
// and that is resumed with the new words, so that the model is given each turn as a turn, as the live site sends it.
function promptFor({ session, messages, part, model }) {
  const last = messages[messages.length - 1];
  const words = contentText(last.content);
  const kept = part === "coach" ? undefined : claudeSessionBySiteSession.get(session);
  if (messages.length === 1) return { words };
  if (kept && messages.length === kept.count + 2) return { words, resume: kept.id };
  return { words, ...writeTranscript(messages.slice(0, -1), model) };
}

/** The turns as a transcript, where Claude Code looks for the sessions of the folder it runs in. */
function writeTranscript(turns, model) {
  const id = randomUUID();
  const config = resolvePath(WORK, process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"));
  const folder = join(config, "projects", realpathSync(WORK).replace(/[^a-zA-Z0-9]/g, "-"));
  let parent = null;
  const lines = turns.map(({ role, content }) => {
    const uuid = randomUUID();
    const other = Array.isArray(content) && content.find((b) => b.type !== "text");
    if (other) throw new Error(`one of them holds a ${other.type} block, and only words can be handed over`);
    const text = contentText(content);
    if (!text.trim()) throw new Error("one of them is empty, and Claude Code would put words of its own in it");
    const message = role === "user" ? { role, content: text }
      : { role, type: "message", id: `msg_${uuid.replace(/-/g, "")}`, model, content: [{ type: "text", text }] };
    const line = { type: role, uuid, parentUuid: parent, sessionId: id, timestamp: new Date().toISOString(), message };
    parent = uuid;
    return JSON.stringify(line) + "\n";
  });
  mkdirSync(folder, { recursive: true });
  const transcript = join(folder, `${id}.jsonl`);
  writeFileSync(transcript, lines.join(""));
  return { resume: id, transcript };
}

/** Whether an address is this machine's own, 127.0.0.1: where the free check's stand-in for Anthropic listens. */
function onThisMachine(address) {
  try { return new URL(address).hostname === "127.0.0.1"; } catch { return false; }
}

/** Claude Code's environment. No key and no address of the machine's is passed on, so that nothing is billed to a key.
 *  The one exception is a stand-in on this machine: it is given one fixed word as the key, and no sign-in. */
function claudeEnv() {
  const env = { ...process.env };
  const address = env.ANTHROPIC_BASE_URL;
  for (const k of ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL", "CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_EXTRA_BODY"]) delete env[k];
  // These override the effort and the thinking that the run asks for, which are the coach's own.
  for (const k of ["CLAUDE_CODE_EFFORT_LEVEL", "CLAUDE_CODE_DISABLE_THINKING"]) delete env[k];
  if (onThisMachine(address)) {
    for (const k of ["CLAUDE_CODE_OAUTH_TOKEN", "CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX", "CLAUDE_CODE_USE_FOUNDRY"]) delete env[k];
    Object.assign(env, { ANTHROPIC_BASE_URL: address, ANTHROPIC_API_KEY: "stand-in" });
  }
  return env;
}

// Each message of a run reports what it used when it ends; a run stopped early never gives its total.
function addUsage(sum, used) {
  for (const [key, value] of Object.entries(used ?? {})) {
    if (typeof value === "number") sum[key] = (sum[key] ?? 0) + value;
    else if (key === "cache_creation" && value) sum[key] = addUsage(sum[key] ?? {}, value);
  }
  return sum;
}

function runCoach(body, write) {
  return new Promise((resolve) => {
    // Turns that can't be handed over as turns fail the turn. They are never packed into one message.
    let prompt;
    try {
      prompt = promptFor(body);
    } catch (error) {
      write({ error: `The earlier turns could not be handed to Claude Code (${error.message}).` });
      return resolve();
    }
    const { words, resume, transcript } = prompt;
    const run = randomUUID();
    spoken.set(run, false);
    const ending = { request: body.check ?? null, fit: body.fit ?? null, checked: body.checked ?? {}, lines: body.checkLines ?? [], state: newEnding(body.member ?? "", body.scene ?? "", body.rows ?? [], hintsIn(body.messages ?? []), body.own ?? {}), part: body.part,
      found: Promise.resolve([]), finish: null, answered: null, closing: null, touched: false, over: false };
    if (typeof body.answer === "string") ending.state.answer = { reply: body.answer };
    endings.set(run, ending);
    trace(run, "start", { session: String(body.session).slice(0, 8), messages: body.messages.length, resumed: Boolean(resume), part: body.part,
      last: clip(contentText(body.messages[body.messages.length - 1].content)) });

    const systemFile = join(WORK, `system-${run}.md`);
    writeFileSync(systemFile, body.system.join("\n\n") +
      `\n\nOn this copy of the site the tools are named ${body.tools.map((t) => PREFIX + t.name).join(", ")}.`);
    const mcpFile = join(WORK, `mcp-${run}.json`);
    writeFileSync(mcpFile, JSON.stringify({ mcpServers: { coach: {
      command: process.execPath,
      args: [join(HERE, "coach-tools.mjs")],
      env: { COACH_TOOLS: JSON.stringify(body.tools), COACH_REPLIES: JSON.stringify(body.replies), COACH_BRIDGE: SELF, COACH_RUN: run },
    } } }));

    const args = ["-p", "--model", body.model, "--effort", body.effort ?? "low", "--system-prompt-file", systemFile,
      "--tools", "", "--mcp-config", mcpFile, "--strict-mcp-config",
      "--allowedTools", body.tools.map((t) => PREFIX + t.name).join(","),
      "--setting-sources", "", "--disable-slash-commands",
      "--output-format", "stream-json", "--verbose", "--include-partial-messages"];
    if (resume) args.push("--resume", resume, "--fork-session");

    const env = claudeEnv();
    // Claude Code has no switch that turns Haiku's thinking off, so a coach without it has the field added to every request.
    if (body.thinking === false) env.CLAUDE_CODE_EXTRA_BODY = JSON.stringify({ thinking: { type: "disabled" } });
    const child = spawn(CLAUDE, args, { cwd: WORK, env, stdio: ["pipe", "pipe", "pipe"] });
    const spawned = Date.now();
    child.stdin.end(words);

    const content = [];
    let usage = {}, sessionId = null, done = false, stopReason = "end_turn", err = "", held = "";
    // The coach sends his words and every tool call that follows them as one message. A message in
    // which he calls a tool after speaking is his last for the turn: the site ends its own turn
    // there, so all of that message is passed on, and Claude Code is stopped before he says more.
    let lastMessage = false, cacheWrites = null, read = null;
    // The model that answered, as Claude Code reports it, and what each request of the turn used.
    let answeredAs = null, refused = false;
    const requests = [];
    const finish = (extra) => {
      if (done) return;
      done = true;
      write({ done: { model: answeredAs ?? body.model, usage, requests, stop_reason: stopReason, content, ...extra } });
    };
    // A refusal ends the run at once: Claude Code would otherwise ask the model again, with a note of its own.
    const refuse = () => {
      refused = true;
      stopReason = "refusal";
      finish();
      child.kill();
    };
    // An end taken (POST /end) is his last message: the website says the ending it carries.
    ending.finish = (ended, found) => { lastMessage = true; stopReason = "tool_use"; ending.over = true; finish({ ended, found }); };
    // His answer to her last words, taken: the website says it at once, with his goodbye. It is the last the member does:
    // the website asks the coach for the rest, in a run of his own.
    ending.answered = (reply) => {
      if (done) return;
      write({ answered: reply });
      if (body.part !== "member") return;
      lastMessage = true;
      stopReason = "tool_use";
      finish();
    };
    // His claim and his end, taken: the website begins the coaching while the search still runs.
    ending.closing = (taken) => { if (!done) write({ closing: taken }); };

    child.stdout.on("data", (chunk) => {
      held += chunk;
      let at;
      while ((at = held.indexOf("\n")) >= 0) {
        const line = held.slice(0, at).trim();
        held = held.slice(at + 1);
        if (!line) continue;
        let m;
        try { m = JSON.parse(line); } catch { continue; }
        const event = m.type === "stream_event" ? m.event : null;
        if (m.type === "system" && m.subtype === "init") {
          sessionId = m.session_id;
          // From here on it is the model's own time, without Claude Code's start: the member trial times his lines by it.
          trace(run, "ready");
          // The live site has no such start, so the site takes it off the times it logs.
          if (!done) write({ ready: Date.now() - spawned });
        }
        if (m.type === "result") sessionId = m.session_id ?? sessionId;
        if (done) {
          // His next message is starting, so the results of his tool calls are in Claude Code's
          // record of the session, and the next turn can resume it.
          if (lastMessage && event?.type === "message_start") child.kill();
          continue;
        }
        if (event?.type === "content_block_delta" && event.delta?.type === "text_delta") {
          if (event.delta.text.trim()) spoken.set(run, true);
          write({ text: event.delta.text });
        }
        // Only a message's start says how long its cache writes are kept, which sets their price.
        if (event?.type === "message_start") {
          cacheWrites = event.message?.usage?.cache_creation ?? null;
          read = event.message?.usage ?? {};
          answeredAs = event.message?.model ?? answeredAs;
          requests.push({ ...event.message?.usage });
        }
        // When the model began, with what, and how much of the prompt it read from the cache: a slow line shows where its
        // time went (release run 51732711307: a member's first word came 0.3 s later, and nothing told why).
        if (event?.type === "content_block_start" && read) {
          trace(run, "began", { with: event.content_block?.type, cached: read.cache_read_input_tokens ?? 0, wrote: read.cache_creation_input_tokens ?? 0, fresh: read.input_tokens ?? 0 });
          read = null;
        }
        if (event?.type === "message_delta" && requests.length) Object.assign(requests[requests.length - 1], event.usage);
        if (event?.type === "message_delta") addUsage(usage, { ...(cacheWrites ? { cache_creation: cacheWrites } : {}), ...event.usage });
        // The model's own stop, or Claude Code's word for a refusal: on the message it writes itself, or on the result.
        if ([event?.delta?.stop_reason, m.message?.stop_reason, m.type === "result" ? m.stop_reason : null].includes("refusal")) {
          refuse();
          continue;
        }
        if (m.type === "assistant") {
          // Claude Code's own words for a fault of its own carry "<synthetic>", which is no model.
          if (m.message?.model && m.message.model !== "<synthetic>") answeredAs = m.message.model;
          for (const b of m.message?.content ?? []) {
            if (b.type === "text" && b.text) content.push({ type: "text", text: b.text, citations: null });
            if (b.type === "text" && b.text) trace(run, "text", { coach: coachWords(b.text), said: clip(b.text) });
            if (b.type === "tool_use" && b.name.startsWith(PREFIX)) {
              const name = b.name.slice(PREFIX.length);
              content.push({ type: "tool_use", id: b.id, name, input: b.input });
              // The ending's parts are judged when their tools run (POST /check, POST /end); any other tool called after
              // he has spoken ends his turn.
              if (!["answer_last_words", "check_point", "end_practice"].includes(name) && spoken.get(run)) { lastMessage = true; stopReason = "tool_use"; }
              trace(run, "tool", { name, ...(b.input?.claim ? { claim: clip(b.input.claim), row: b.input.row } : {}), ...(b.input?.worked ? { worked: clip(b.input.worked, 400) } : {}), last: lastMessage });
            }
          }
        }
        if (event?.type === "message_stop" && lastMessage) finish();
        if (m.type === "result") {
          usage = m.usage ?? usage;
          if (m.is_error && !content.length) {
            done = true;
            write({ error: String(m.result ?? m.errors?.join(" ") ?? m.subtype).slice(0, 300) });
          }
        }
      }
    });
    child.stderr.on("data", (d) => { err = (err + d).slice(-2000); });
    // The transcript written for this run alone goes when the run has ended.
    const clear = () => { if (transcript) rmSync(transcript, { force: true }); };
    child.on("error", (e) => { clear(); if (!done) { done = true; write({ error: `Claude Code could not be started (${e.message}).` }); } resolve(); });
    child.on("close", async (code) => {
      clear();
      trace(run, "end", { code, stopped: lastMessage ? "after his last message" : "by itself", stop_reason: stopReason });
      spoken.delete(run);
      endings.delete(run);
      // A refused run's session holds the refused words, so it is never gone on from.
      if (sessionId && !refused && body.part !== "coach" && (code === 0 || content.length)) claudeSessionBySiteSession.set(body.session, { id: sessionId, count: body.messages.length });
      // A part still being judged is settled before the ending is made of what was taken.
      await ending.turn;
      if (!done && ending.touched && !ending.over && !body.aside && body.part !== "member" && (code === 0 || content.length)) {
        // The coach stopped before the end was taken: the website still says his goodbye and the coaching made of the
        // parts that were taken.
        const claim = ending.state.claim || null;
        finish({ ended: { claim, outcome: claim && outcomeOf(await ending.found, claim.turnsAfter), end: endFrom(ending.state) } });
      }
      if (!done) {
        if (code === 0) finish();
        else { done = true; write({ error: `Claude Code stopped (exit ${code}): ${err.trim().slice(-300)}` }); }
      }
      resolve();
    });
  });
}

const turnQueues = new Map();

createServer(async (req, res) => {
  const url = new URL(req.url, SELF);
  if (req.method === "GET" && url.pathname === "/spoken") {
    res.writeHead(200, { "content-type": "application/json" });
    const run = url.searchParams.get("run");
    return res.end(JSON.stringify({ spoken: spoken.get(run) === true }));
  }
  if (req.method === "GET" && url.pathname === "/") {
    res.writeHead(200, { "content-type": "text/plain" });
    return res.end(`The coach bridge is running, with Claude Code at ${CLAUDE}.\n`);
  }
  // The ending's parts as the coach's tools hand them over (coach-tools.mjs), judged by the website's own rule
  // (src/ending-parts.mjs). A claim taken starts the check, which runs while he goes on; an end taken waits on what it
  // finds and ends the run with the ending.
  if (req.method === "POST" && (url.pathname === "/check" || url.pathname === "/end" || url.pathname === "/answer")) {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const run = url.searchParams.get("run") ?? "";
    const found = endings.get(run);
    let args = {};
    try { args = JSON.parse(raw) ?? {}; } catch {}
    if (found) found.touched = true;
    const judged = async () => {
      if (!found) return "Unknown tool.";
      if (url.pathname === "/answer") {
        const verdict = judgeAnswer(found.state, args, found.lines);
        if (verdict === "taken") found.answered?.(found.state.answer.reply);
        return answerReply(found.state, verdict, found.checked);
      }
      if (found.part === "member") return found.checked.answerFirst;
      if (url.pathname === "/check") {
        let verdict = judgeClaim(found.state, args, found.lines);
        const claim = found.state.claim;
        const ask = (b) => askClaudeCode(b, CLAUDE);
        // The search runs beside the fit check, and what it found of an answer that goes back is dropped.
        const search = verdict === "taken" && claim.answer && !claim.own ? findAnswer(found.request, claim.answer, found.lines, { ask }) : Promise.resolve([]);
        if (verdict === "taken" && claim.answer && found.fit) {
          const row = rowClaim(found.state);
          const asked = await askFit(row ? found.fit.row : found.fit.own, claim.quote, claim.answer, leadUp(found.lines, claim.at), row, { ask });
          verdict = judgeFit(found.state, asked);
          trace(run, "fit", { claim: clip(claim.quote), said: asked.map((s) => (s === null ? "no answer" : s ? "yes" : "no")).join(" | ") });
        }
        if (verdict === "taken") found.found = found.state.claim.answer ? search : Promise.resolve([]);
        return backReply(found.state, verdict, found.checked, CLAIM_REPLIES);
      }
      const verdict = judgeEnd(found.state, args, found.lines);
      if (verdict === "taken") {
        const claim = found.state.claim || null;
        found.closing?.({ claim, end: found.state.end });
        const asked = await found.found;
        const outcome = claim && outcomeOf(asked, claim.turnsAfter);
        // What each asking found, for whoever reads the round: the site says nothing of it (outcomeOf).
        const said = asked.map((f) => (f ? f.join(" / ") || "none" : "no answer")).join(" | ");
        trace(run, "check", { answer: outcome ?? "no claim", ...(said ? { reply: said } : {}) });
        found.finish?.({ claim, outcome, end: found.state.end }, asked);
      }
      return backReply(found.state, verdict, found.checked, END_REPLIES);
    };
    // Parts called side by side are judged one after another, in the order they came, as the live site judges them: the
    // fit check takes a moment, and a part judged meanwhile would go by a claim that is not settled.
    const mine = (found?.turn ?? Promise.resolve()).then(judged);
    if (found) found.turn = mine.catch(() => {});
    const text = (await mine) || "Unknown tool.";
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ text }));
  }
  // The search for the answer in the second try, asked by the website itself (src/point-check.ts, makeBridgeCheck).
  if (req.method === "POST" && url.pathname === "/find") {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    let asked;
    try { asked = JSON.parse(raw); } catch { res.writeHead(400); return res.end("Not JSON."); }
    const found = await findAnswer(asked.request, asked.answer, asked.lines ?? [], { ask: (b) => askClaudeCode(b, CLAUDE) });
    trace("try", "check", { answer: "these words in the second try", reply: found.map((f) => (f ? f.join(" / ") || "none" : "no answer")).join(" | ") });
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ found }));
  }
  if (req.method === "GET" && url.pathname === "/trace") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify(traces));
  }
  if (req.method === "POST" && url.pathname === "/trace") {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    try {
      const said = JSON.parse(raw);
      trace(said.run ?? "", "reply", { name: clip(said.name, 40), text: clip(said.text) });
    } catch {}
    res.writeHead(204);
    return res.end();
  }
  if (req.method !== "POST" || url.pathname !== "/coach") { res.writeHead(404); return res.end(); }
  let raw = "";
  for await (const chunk of req) raw += chunk;
  let body;
  try { body = JSON.parse(raw); } catch { res.writeHead(400); return res.end("Not JSON."); }
  res.writeHead(200, { "content-type": "application/x-ndjson" });
  const write = (m) => res.write(JSON.stringify(m) + "\n");
  // The coach's run goes by no session of the talk's, so neither waits on the other.
  const mine = body.part === "coach" ? runCoach(body, write) : (turnQueues.get(body.session) ?? Promise.resolve()).then(() => runCoach(body, write));
  if (body.part !== "coach") turnQueues.set(body.session, mine);
  const began = Date.now();
  await mine;
  console.log(`${new Date().toLocaleTimeString()}  coach turn for session ${String(body.session).slice(0, 8)}: ${((Date.now() - began) / 1000).toFixed(1)} s`);
  res.end();
}).listen(PORT, "127.0.0.1", () => {
  if (!CLAUDE) {
    console.error("Claude Code was not found. Install it, or set CLAUDE_BIN to claude.exe.");
    process.exit(1);
  }
  console.log(`The coach bridge is listening at ${SELF}, with Claude Code at ${CLAUDE}.`);
});
