import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { askClaudeCode, checkPointAnswer } from "./point-check.mjs";
import { REPLY_SLOT, pointIsJoined } from "../src/point-reply.mjs";
import { pointIsTheirs } from "../src/point-owner.mjs";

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
// Each run's point check: the request the site built, with the point to put in its place (src/point-check.ts).
const checks = new Map();
// Each run's state for the one rule for ending a practice (src/anthropic.ts, earlyEnds), and its verdict on each
// end_practice in order, for coach-tools.mjs. Practice rounds of Dec 21, 2026 (run 50907920026): coach-tools asked
// before the bridge had read the coaching just before the end, so the bridge judges each end as it reads it.
const endings = new Map();
const endVerdicts = new Map();
// The coach's own words in a text: what is left outside the member's marks.
const coachWords = (text) => /\p{L}/u.test(text.replace(/<member>[\s\S]*?(<\/member>|$)/g, ""));
// Coaching that end_practice carries, which the website says when he said none after the check (src/anthropic.ts, coachingToSay).
const carriesCoaching = (input) => typeof input?.coaching === "string" && coachWords(input.coaching);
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

function promptFor(session, messages) {
  const last = messages[messages.length - 1];
  const words = contentText(last.content);
  const kept = claudeSessionBySiteSession.get(session);
  if (messages.length === 1) return { words };
  if (kept && messages.length === kept.count + 2) return { words, resume: kept.id };
  return { words: replayConversationPrompt(messages.slice(0, -1), words) };
}

function replayConversationPrompt(earlier, words) {
  const before = earlier.map((m) => `${m.role === "user" ? "Trainee" : "Coach"}: ${contentText(m.content)}`).join("\n\n");
  return `[Site note, not said by the trainee: the conversation so far, which you had with him before now:]\n\n${before}\n\n[His newest words follow.]\n\n${words}`;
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
    const run = randomUUID();
    spoken.set(run, false);
    endVerdicts.set(run, []);
    endings.set(run, { checked: false, coached: false, refused: false });
    checks.set(run, { request: body.check ?? null, replies: body.replies, lines: body.checkLines ?? [] });
    const { words, resume } = promptFor(body.session, body.messages);
    trace(run, "start", { session: String(body.session).slice(0, 8), messages: body.messages.length, resumed: Boolean(resume),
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

    const args = ["-p", "--model", body.model, "--effort", "low", "--system-prompt-file", systemFile,
      "--tools", "", "--mcp-config", mcpFile, "--strict-mcp-config",
      "--allowedTools", body.tools.map((t) => PREFIX + t.name).join(","),
      "--setting-sources", "", "--disable-slash-commands",
      "--output-format", "stream-json", "--verbose", "--include-partial-messages"];
    if (resume) args.push("--resume", resume, "--fork-session");

    const env = { ...process.env };
    for (const k of ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL", "CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT"]) delete env[k];
    const child = spawn(CLAUDE, args, { cwd: WORK, env, stdio: ["pipe", "pipe", "pipe"] });
    child.stdin.end(words);

    const content = [];
    let usage = {}, sessionId = null, done = false, stopReason = "end_turn", err = "", held = "";
    // The coach sends his words and every tool call that follows them as one message. A message in
    // which he calls a tool after speaking is his last for the turn: the site ends its own turn
    // there, so all of that message is passed on, and Claude Code is stopped before he says more.
    let lastMessage = false, cacheWrites = null;
    const finish = (extra) => {
      if (done) return;
      done = true;
      write({ done: { model: body.model, usage, stop_reason: stopReason, content, ...extra } });
    };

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
        if (m.type === "system" && m.subtype === "init") sessionId = m.session_id;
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
        if (event?.type === "message_start") cacheWrites = event.message?.usage?.cache_creation ?? null;
        if (event?.type === "message_delta") addUsage(usage, { ...(cacheWrites ? { cache_creation: cacheWrites } : {}), ...event.usage });
        if (m.type === "assistant") {
          for (const b of m.message?.content ?? []) {
            if (b.type === "text" && b.text) content.push({ type: "text", text: b.text, citations: null });
            const ending = endings.get(run);
            if (b.type === "text" && ending?.checked && coachWords(b.text ?? "")) ending.coached = true;
            if (b.type === "text" && b.text) trace(run, "text", { coach: coachWords(b.text), said: clip(b.text) });
            if (b.type === "tool_use" && b.name.startsWith(PREFIX)) {
              content.push({ type: "tool_use", id: b.id, name: b.name.slice(PREFIX.length), input: b.input });
              // The one rule for ending a practice (src/anthropic.ts, earlyEnds), judged here in the order Claude Code
              // gives the blocks, since the tool can run before this is read; coach-tools.mjs gives the refusal.
              let early = false;
              if (ending && b.name === PREFIX + "check_point") ending.checked = true;
              if (ending && b.name === PREFIX + "end_practice") {
                early = !ending.refused && !(ending.checked && (ending.coached || carriesCoaching(b.input)));
                if (early) ending.refused = true;
                endVerdicts.get(run)?.push(early);
              }
              // An end taken that carries the coaching is his last message too, said or not: the website says it for him
              // (src/anthropic.ts). Run 50933139308: with nothing said, he was told he had been heard, and went on.
              const carried = b.name === PREFIX + "end_practice" && !early && carriesCoaching(b.input);
              if (b.name !== PREFIX + "check_point" && (spoken.get(run) || carried) && !early) { lastMessage = true; stopReason = "tool_use"; }
              trace(run, "tool", { name: b.name.slice(PREFIX.length), ...(b.name === PREFIX + "end_practice" ? { refused: early } : {}),
                ...(b.input?.point ? { point: clip(b.input.point) } : {}), last: lastMessage });
            }
          }
        }
        if (event?.type === "message_stop" && lastMessage) finish();
        if (m.type === "result") {
          usage = m.usage ?? usage;
          if (m.is_error && !content.length) {
            done = true;
            write({ error: String(m.result ?? m.subtype).slice(0, 300) });
          }
        }
      }
    });
    child.stderr.on("data", (d) => { err = (err + d).slice(-2000); });
    child.on("error", (e) => { if (!done) { done = true; write({ error: `Claude Code could not be started (${e.message}).` }); } resolve(); });
    child.on("close", (code) => {
      trace(run, "end", { code, stopped: lastMessage ? "after his last message" : "by itself", stop_reason: stopReason });
      spoken.delete(run);
      checks.delete(run);
      endings.delete(run);
      endVerdicts.delete(run);
      if (sessionId && (code === 0 || content.length)) claudeSessionBySiteSession.set(body.session, { id: sessionId, count: body.messages.length });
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
    return res.end(JSON.stringify({ spoken: spoken.get(run) === true, ends: endVerdicts.get(run) ?? [] }));
  }
  if (req.method === "GET" && url.pathname === "/") {
    res.writeHead(200, { "content-type": "text/plain" });
    return res.end(`The coach bridge is running, with Claude Code at ${CLAUDE}.\n`);
  }
  if (req.method === "POST" && url.pathname === "/check") {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const found = checks.get(url.searchParams.get("run"));
    let point = "";
    try { point = String(JSON.parse(raw).point ?? ""); } catch {}
    const replies = found?.replies ?? {};
    // A line of theirs given as his point is not asked about (src/point-owner.mjs, release run 51044175882).
    const theirs = Boolean(replies.check_point_theirs) && pointIsTheirs(point, found?.lines ?? []);
    // Nor is a point joined from more than one of his lines (src/point-reply.mjs, release run 51136006893).
    const joined = !theirs && Boolean(replies.check_point_joined) && pointIsJoined(point, found?.lines ?? []);
    const { answer, reply } = theirs || joined ? { answer: null, reply: null }
      : await checkPointAnswer(found?.request, point, { ask: (b) => askClaudeCode(b, CLAUDE), lines: found?.lines ?? [] });
    // A yes with her reply, confirmed in one of her lines (src/point-reply.mjs), when the site sent a reply for it.
    const withReply = answer === true && reply && replies.check_point_yes_with ? replies.check_point_yes_with.replace(REPLY_SLOT, () => reply) : null;
    const text = theirs ? replies.check_point_theirs : joined ? replies.check_point_joined
      : withReply ?? (answer === true ? replies.check_point_yes : answer === false ? replies.check_point_no : replies.check_point);
    trace(url.searchParams.get("run") ?? "", "check", { answer: theirs ? "theirs" : joined ? "joined" : answer === true ? (withReply ? "yes, with her reply" : "yes") : answer === false ? "no" : "none", ...(withReply ? { reply } : {}) });
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ text: text ?? "The check could not be made." }));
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
  const before = turnQueues.get(body.session) ?? Promise.resolve();
  const mine = before.then(() => runCoach(body, write));
  turnQueues.set(body.session, mine);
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
