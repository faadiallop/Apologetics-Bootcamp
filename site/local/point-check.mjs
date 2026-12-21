import { spawn } from "node:child_process";

// The point check of a practice round run through the local bridge (src/point-check.ts builds the request;
// the bridge puts the point in and sends it, since the coach's tools run inside Claude Code there).
//
// The tests run on the owner's own Claude usage, not on an API key (the owner, Dec 21, 2026: "we should be
// testing with my personal usage"). So, unless POINT_CHECK_API_KEY names a key, the check is asked of Claude
// Code, signed in as the owner, with the same model, effort, system prompt and question, and no tools.

export const POINT_SLOT = "{{the member's point}}";
export const CHECK_KEY = process.env.POINT_CHECK_API_KEY || "";

const firstWord = (text) => {
  const word = String(text ?? "").trim().toLowerCase().match(/[a-z]+/)?.[0];
  return word === "yes" ? true : word === "no" ? false : null;
};

/** Asks Claude Code the request's one question and gives back what it said. */
export function askClaudeCode(body, claude = process.env.CLAUDE_BIN || "claude") {
  const args = ["-p", "--model", body.model, "--effort", body.output_config?.effort ?? "low",
    "--system-prompt", body.system, "--tools", "", "--strict-mcp-config", "--output-format", "text"];
  return new Promise((resolve, reject) => {
    // As the request asks: no thinking when it turns thinking off, else Claude Code's own (adaptive) thinking.
    const thinking = body.thinking?.type === "disabled" ? { MAX_THINKING_TOKENS: "0" } : {};
    const child = spawn(claude, args, { env: { ...process.env, ...thinking }, stdio: ["pipe", "pipe", "pipe"] });
    let out = "", err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`Claude Code ended with ${code}: ${(err || out).trim().slice(0, 300)}`))));
    child.stdin.end(body.messages.map((m) => m.content).join("\n\n"));
  });
}

export async function checkPoint(request, point, { key = CHECK_KEY, call = fetch, ask = askClaudeCode, onError = (why) => console.error(`The point check failed (${why}).`) } = {}) {
  if (!request || !point) return null;
  const body = JSON.parse(JSON.stringify(request));
  for (const m of body.messages) if (typeof m.content === "string") m.content = m.content.replace(POINT_SLOT, point);
  try {
    if (!key) return firstWord(await ask(body));
    const res = await call("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(`${res.status}: ${data?.error?.message ?? ""}`);
    return firstWord((data.content ?? []).filter((b) => b.type === "text").map((b) => b.text).join(" "));
  } catch (error) {
    onError(String(error?.message ?? error).slice(0, 300));
    return null;
  }
}
