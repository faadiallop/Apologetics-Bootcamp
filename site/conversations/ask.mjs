// Puts conversation tests to the site's own turn (turn.ts) for measure/ask_tests.py, which gives them as JSON on stdin,
// {tests, coach, dry}, and reads what came of each on stdout. Unless dry, the local copy's bridge is started behind the
// turn, so that the coach is Claude Code on the owner's plan.

import { spawn } from "node:child_process";
import { readFileSync, writeSync } from "node:fs";
import { createServer } from "node:net";
import { text } from "node:stream/consumers";
import { fileURLToPath } from "node:url";
import { runnerImport } from "vite";

const SITE = fileURLToPath(new URL("..", import.meta.url));

/** turn.ts and the site behind it, loaded as the site is built: its .md files as text. */
async function loadTurn() {
  const markdown = { name: "markdown-as-text", enforce: "pre", load: (id) => (id.endsWith(".md") ? `export default ${JSON.stringify(readFileSync(id, "utf8"))};` : undefined) };
  return (await runnerImport(fileURLToPath(new URL("turn.ts", import.meta.url)), { configFile: false, root: SITE, logLevel: "error", plugins: [markdown] })).module;
}

async function startBridge() {
  const port = await new Promise((resolve) => {
    const s = createServer();
    s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
  const child = spawn(process.execPath, [fileURLToPath(new URL("../local/coach-bridge.mjs", import.meta.url))],
    { env: { ...process.env, COACH_BRIDGE_PORT: String(port) }, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((resolve, reject) => {
    child.stdout.on("data", (d) => { if (String(d).includes("listening")) resolve(); });
    child.on("exit", (code) => reject(new Error(`the coach's bridge exited (${code})`)));
  });
  return { url: `http://127.0.0.1:${port}`, stop: () => child.kill() };
}

// Read as a stream: all the tests together are long, and reading a pipe at once fails where it has no more yet.
const { tests, coach, dry } = JSON.parse(await text(process.stdin));
const { askSite } = await loadTurn();
const bridge = dry ? null : await startBridge();
const out = [];
try {
  for (const test of tests) {
    try {
      out.push(await askSite(test, { coach: coach ?? undefined, dry, ...(bridge ? { bridge: bridge.url } : {}) }));
    } catch (error) {
      out.push({ error: String(error.message ?? error).slice(0, 300) });
    }
  }
} finally {
  bridge?.stop();
}
// Written whole before the process ends: a request is long, and stdout is a pipe.
for (let text = Buffer.from(JSON.stringify(out)), at = 0; at < text.length;) {
  try { at += writeSync(1, text, at); } catch (error) { if (error.code !== "EAGAIN") throw error; }
}
process.exit(0);
