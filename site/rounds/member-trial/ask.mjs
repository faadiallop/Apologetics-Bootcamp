import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// One question to Claude Code as the coach bridge asks the coach (local/coach-bridge.mjs): the same model settings and the
// same sign-in, with the words as they come. Times are counted from Claude Code's own start of the question, so that its
// start-up, which the live site does not have, is in none of them.
export function ask(claude, { system, prompt, model, effort = "low", thinking = true, schema }) {
  const dir = join(tmpdir(), "bootcamp-member-trial");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `system-${randomUUID()}.md`);
  writeFileSync(file, system);
  const args = [...claude.prefix, "-p", "--model", model, "--effort", effort, "--system-prompt-file", file, "--tools", "", "--strict-mcp-config",
    "--setting-sources", "", "--disable-slash-commands", "--no-session-persistence", "--output-format", "stream-json", "--verbose", "--include-partial-messages",
    ...(schema ? ["--json-schema", JSON.stringify(schema)] : [])];
  const env = { ...process.env };
  for (const k of ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL", "CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT"]) delete env[k];
  // As point-check.mjs turns it off: Claude Code's own (adaptive) thinking otherwise, as for the coach.
  if (!thinking) env.MAX_THINKING_TOKENS = "0";
  return new Promise((ok, no) => {
    const p = spawn(claude.command, args, { cwd: dir, env, timeout: 5 * 60_000, stdio: ["pipe", "pipe", "pipe"] });
    let held = "", err = "", ready = Date.now(), text = "", result = null;
    const heard = [];
    p.stdout.on("data", (chunk) => {
      held += chunk;
      let at;
      while ((at = held.indexOf("\n")) >= 0) {
        const line = held.slice(0, at).trim();
        held = held.slice(at + 1);
        let m;
        try { m = JSON.parse(line); } catch { continue; }
        if (m.type === "system" && m.subtype === "init") ready = Date.now();
        const delta = m.type === "stream_event" && m.event?.type === "content_block_delta" && m.event.delta?.type === "text_delta" ? m.event.delta.text : "";
        if (delta) { text += delta; heard.push([text.length, Date.now() - ready]); }
        if (m.type === "result") result = m;
      }
    });
    p.stderr.on("data", (d) => (err = (err + d).slice(-400)));
    p.on("error", no);
    p.on("close", (code) => {
      rmSync(file, { force: true });
      if (!result || result.is_error) return no(Object.assign(new Error(`claude exited ${code}: ${String(result?.result ?? err).slice(0, 300)}`), { usd: Number(result?.total_cost_usd) || 0 }));
      ok({ text, heard, end: heard.at(-1)?.[1] ?? 0, usd: Number(result.total_cost_usd) || 0, answer: result.structured_output ?? null });
    });
    p.stdin.end(prompt);
  });
}

/** When the words after the first n characters began to come. */
export const cameAfter = (heard, n) => heard.find(([length]) => length > n)?.[1] ?? heard.at(-1)?.[1] ?? 0;
