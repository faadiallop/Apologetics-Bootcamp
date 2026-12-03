// The coach on the owner's own Claude subscription, for a copy of the site on his own machine only.
// See local/README.md. The Worker cannot start a program, so with COACH_ENGINE = "claude-code" it
// sends each coach call here instead of to the Claude API, and this runs it through Claude Code
// (`claude -p`), signed in as the owner. The live site never comes here: it has no such bridge, and
// the Worker obeys COACH_ENGINE only at a local address.
//
// POST /coach {session, model, system: [text], tools, replies, messages}
//   answers with one JSON object per line: {"text"} as the coach's words are written, then
//   {"done": {model, usage, stop_reason, content}}, the same shape as an API response, or {"error"}.
// GET /spoken?run=<id>  whether the coach has said anything yet in that call (for coach-tools.mjs).
//
// One Claude Code session follows one session of the site: each turn resumes the last turn's session
// with his newest words, forked, so a turn that fails or is tried again leaves the last one as it was.

import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.COACH_BRIDGE_PORT || 8788);
const SELF = `http://127.0.0.1:${PORT}`;
// Claude Code keeps each session under a folder named for the folder it runs in, so all of the
// coach's sessions are kept together, away from the repo's, and none of the repo's CLAUDE.md is read.
const WORK = join(tmpdir(), "bootcamp-coach");
mkdirSync(WORK, { recursive: true });
const PREFIX = "mcp__coach__";

/** Claude Code: CLAUDE_BIN, else `claude` on the PATH, else the copy the Claude desktop app keeps. */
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

// The site's session → the Claude Code session its last turn ended in, and how many messages it held.
const sessions = new Map();
// Calls under way: run id → whether the coach has spoken yet.
const spoken = new Map();

function contentText(content) {
  return typeof content === "string" ? content : content.map((b) => (b.type === "text" ? b.text : "")).join("\n");
}

/** What to send Claude Code for this call, and which of its sessions to go on from, if any. */
function promptFor(session, messages) {
  const last = messages[messages.length - 1];
  const words = contentText(last.content);
  const kept = sessions.get(session);
  if (messages.length === 1) return { words };
  if (kept && messages.length === kept.count + 2) return { words, resume: kept.id };
  // The bridge was started again part-way through a session, or a session was picked up: tell the
  // coach what has passed, since there is no Claude Code session to go on from.
  const before = messages.slice(0, -1).map((m) => `${m.role === "user" ? "Trainee" : "Coach"}: ${contentText(m.content)}`).join("\n\n");
  return { words: `[Site note, not said by the trainee: the conversation so far, which you had with him before now:]\n\n${before}\n\n[His newest words follow.]\n\n${words}` };
}

function runCoach(body, write) {
  return new Promise((resolve) => {
    const run = randomUUID();
    spoken.set(run, false);
    const { words, resume } = promptFor(body.session, body.messages);

    const systemFile = join(WORK, `system-${run}.md`);
    writeFileSync(systemFile, body.system.join("\n\n") +
      `\n\nOn this copy of the site the three tools are named ${body.tools.map((t) => PREFIX + t.name).join(", ")}.`);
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

    // Signed in as the owner: no API key is passed on, so Claude Code uses his subscription.
    const env = { ...process.env };
    for (const k of ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL", "CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT"]) delete env[k];
    const child = spawn(CLAUDE, args, { cwd: WORK, env, stdio: ["pipe", "pipe", "pipe"] });
    child.stdin.end(words);

    const content = [];
    let usage = {}, sessionId = null, done = false, stopReason = "end_turn", err = "", held = "";
    let toolSeen = false; // after a tool call that follows speech, nothing more is passed on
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
        if (m.type === "system" && m.subtype === "init") sessionId = m.session_id;
        if (m.type === "stream_event" && !toolSeen && m.event?.type === "content_block_delta" && m.event.delta?.type === "text_delta") {
          if (m.event.delta.text.trim()) spoken.set(run, true);
          write({ text: m.event.delta.text });
        }
        if (m.type === "assistant" && !toolSeen) {
          for (const b of m.message?.content ?? []) {
            if (b.type === "text" && b.text) content.push({ type: "text", text: b.text, citations: null });
            if (b.type === "tool_use" && b.name.startsWith(PREFIX)) {
              content.push({ type: "tool_use", id: b.id, name: b.name.slice(PREFIX.length), input: b.input });
              // Called after he spoke: the live site asks him nothing more, and neither does this.
              if (spoken.get(run)) { toolSeen = true; stopReason = "tool_use"; }
            }
          }
          if (toolSeen) finish();
        }
        if (m.type === "result") {
          sessionId = m.session_id ?? sessionId;
          usage = m.usage ?? {};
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
      spoken.delete(run);
      if (sessionId && (code === 0 || content.length)) sessions.set(body.session, { id: sessionId, count: body.messages.length });
      if (!done) {
        if (code === 0) finish();
        else { done = true; write({ error: `Claude Code stopped (exit ${code}): ${err.trim().slice(-300)}` }); }
      }
      resolve();
    });
  });
}

// One call at a time for each session of the site, so a turn never resumes one still being written.
const queues = new Map();

createServer(async (req, res) => {
  const url = new URL(req.url, SELF);
  if (req.method === "GET" && url.pathname === "/spoken") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ spoken: spoken.get(url.searchParams.get("run")) === true }));
  }
  if (req.method === "GET" && url.pathname === "/") {
    res.writeHead(200, { "content-type": "text/plain" });
    return res.end(`The coach bridge is running, with Claude Code at ${CLAUDE}.\n`);
  }
  if (req.method !== "POST" || url.pathname !== "/coach") { res.writeHead(404); return res.end(); }
  let raw = "";
  for await (const chunk of req) raw += chunk;
  let body;
  try { body = JSON.parse(raw); } catch { res.writeHead(400); return res.end("Not JSON."); }
  res.writeHead(200, { "content-type": "application/x-ndjson" });
  const write = (m) => res.write(JSON.stringify(m) + "\n");
  const before = queues.get(body.session) ?? Promise.resolve();
  const mine = before.then(() => runCoach(body, write));
  queues.set(body.session, mine);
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
