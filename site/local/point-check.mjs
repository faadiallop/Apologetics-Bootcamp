import { spawn } from "node:child_process";
import { ANSWER_SLOT, LINES_SLOT, readFound } from "../src/ending-parts.mjs";

// The answer check of a practice round run through the local bridge (src/point-check.ts builds the request; the
// bridge puts the answer and the conversation in and sends it, since the coach's tools run inside Claude Code there).
// Its cases (test/point-check-live.test.ts) go through filled and findAnswer below too, so that they ask the very
// question the site asks.
//
// The tests run on the owner's own Claude usage, not on an API key (the owner, Dec 21, 2026: "we should be
// testing with my personal usage"). So, unless POINT_CHECK_API_KEY names a key, the check is asked of Claude
// Code, signed in as the owner, with the same model, effort, system prompt and question, and no tools.

export const CHECK_KEY = process.env.POINT_CHECK_API_KEY || "";

/** Asks Claude Code the request's one question and gives back what it said. onCost, when given, is told what the
 *  question cost in US dollars. */
export function askClaudeCode(body, claude = process.env.CLAUDE_BIN || "claude", onCost = null) {
  const args = ["-p", "--model", body.model, "--effort", body.output_config?.effort ?? "low",
    "--system-prompt", body.system, "--tools", "", "--strict-mcp-config", "--output-format", onCost ? "json" : "text"];
  return new Promise((resolve, reject) => {
    // As the request asks: no thinking when it turns thinking off, else Claude Code's own (adaptive) thinking.
    const thinking = body.thinking?.type === "disabled" ? { MAX_THINKING_TOKENS: "0" } : {};
    const child = spawn(claude, args, { env: { ...process.env, ...thinking }, stdio: ["pipe", "pipe", "pipe"] });
    let out = "", err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", reject);
    const said = () => {
      if (!onCost) return out;
      const m = JSON.parse(out);
      onCost(m.total_cost_usd ?? 0);
      if (m.is_error) throw new Error(String(m.result).slice(0, 300));
      return String(m.result ?? "");
    };
    child.on("close", (code) => (code === 0 ? resolve(Promise.resolve().then(said)) : reject(new Error(`Claude Code ended with ${code}: ${(err || out).trim().slice(0, 300)}`))));
    child.stdin.end(body.messages.map((m) => m.content).join("\n\n"));
  });
}

/** The request with the answer and the conversation in their places. */
export function filled(request, answer, lines) {
  const body = JSON.parse(JSON.stringify(request));
  for (const m of body.messages)
    if (typeof m.content === "string") m.content = m.content.replace(ANSWER_SLOT, () => answer).replace(LINES_SLOT, () => lines.join("\n"));
  return body;
}

/** The check asked twice at once, as the site asks it: what each asking found (src/ending-parts.mjs, outcomeOf). */
export const findAnswer = (request, answer, lines, options) =>
  Promise.all([askOnce(request, answer, lines, options), askOnce(request, answer, lines, options)]);

/** Her lines that give the answer, as one asking copied them: [] when it found none, null when it could not say
 *  (src/ending-parts.mjs, readFound). */
async function askOnce(request, answer, lines, { key = CHECK_KEY, call = fetch, ask = askClaudeCode, onError = (why) => console.error(`The answer check failed (${why}).`) } = {}) {
  if (!request || !answer) return null;
  const body = filled(request, answer, lines);
  try {
    if (!key) return readFound(await ask(body));
    const res = await call("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(`${res.status}: ${data?.error?.message ?? ""}`);
    return readFound((data.content ?? []).filter((b) => b.type === "text").map((b) => b.text).join("\n"));
  } catch (error) {
    onError(String(error?.message ?? error).slice(0, 300));
    return null;
  }
}
