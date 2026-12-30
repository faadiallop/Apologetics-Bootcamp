import { spawn } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { askClaudeCode } from "../local/point-check.mjs";
import { askClaude } from "../rounds/claude-cli.mjs";
import { ask } from "../rounds/member-trial/ask.mjs";
import { keepLog } from "../rounds/wait-for.mjs";

// A long dash is three bytes. A stream may hand them over in two pieces, and read as text piece by piece they came out as
// two or three "\uFFFD". That failed C13 of pinned-claude.test.ts at random (#632), and it reached the coach of the local
// copy and of the rounds in his instructions, and could reach what he was heard to say.
const SAID = "Even the demons believe that\u2014and shudder.";

const root = mkdtempSync(join(tmpdir(), "whole-characters-"));
const script = join(root, "fake-claude.mjs"), fake = join(root, "claude"), heard = join(root, "heard.txt");
writeFileSync(script, `import { writeFileSync } from "node:fs";
const pieces = async (text) => {
  const bytes = Buffer.from(text), at = bytes.indexOf(0xe2) + 1;
  process.stdout.write(bytes.subarray(0, at));
  await new Promise((r) => setTimeout(r, 150));
  process.stdout.write(bytes.subarray(at));
};
const given = [];
for await (const chunk of process.stdin) given.push(chunk);
const said = ${JSON.stringify(SAID)};
if (!process.argv.includes("stream-json")) await pieces(said);
else {
  writeFileSync(${JSON.stringify(heard)}, Buffer.concat(given));
  const line = (o) => JSON.stringify(o) + "\\n";
  process.stdout.write(line({ type: "system", subtype: "init", session_id: "s" }));
  await pieces(line({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: said } } }));
  process.stdout.write(line({ type: "assistant", message: { content: [{ type: "text", text: said }] } })
    + line({ type: "result", session_id: "s", usage: { input_tokens: 1, output_tokens: 1 } }));
}
`);
writeFileSync(fake, `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(script)} "$@"\n`);
chmodSync(fake, 0o755);

let bridge, port;
beforeAll(async () => {
  port = await new Promise((resolve) => {
    const s = createServer();
    s.listen(0, "127.0.0.1", () => { const at = s.address().port; s.close(() => resolve(at)); });
  });
  bridge = spawn(process.execPath, [join(__dirname, "..", "local", "coach-bridge.mjs")], {
    env: { ...process.env, COACH_BRIDGE_PORT: String(port), CLAUDE_BIN: fake, TMPDIR: root, CLAUDE_CONFIG_DIR: root, POINT_CHECK_API_KEY: "" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((resolve) => bridge.stdout.on("data", (d) => { if (String(d).includes("listening")) resolve(); }));
}, 20000);
afterAll(() => {
  bridge?.kill();
  rmSync(root, { recursive: true, force: true });
});

it("the bridge gives the coach a long dash whole, and gives back the one he says, when either comes in pieces", async () => {
  const bytes = Buffer.from(JSON.stringify({ session: "s", messages: [{ role: "user", content: SAID }], system: ["You are the coach."], tools: [], replies: {}, model: "m" }));
  const at = bytes.indexOf(0xe2) + 1;
  const answer = await new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: "/coach", method: "POST" }, (res) => {
      let all = "";
      res.setEncoding("utf8").on("data", (d) => { all += d; }).on("end", () => resolve(all));
    }).on("error", reject);
    req.write(bytes.subarray(0, at));
    setTimeout(() => req.end(bytes.subarray(at)), 150);
  });
  expect(readFileSync(heard, "utf8")).toBe(SAID);
  expect(answer.split("\n").filter(Boolean).map((l) => JSON.parse(l).text ?? "").join("")).toBe(SAID);
}, 20000);

it("a question asked of Claude Code gives back a long dash whole", async () => {
  expect(await askClaudeCode({ model: "m", system: "s", messages: [{ content: "q" }] }, fake)).toBe(SAID);
  expect(await askClaude({ command: process.execPath, prefix: [script] }, "q", { model: "m" })).toBe(SAID);
  expect((await ask({ command: process.execPath, prefix: [script] }, { system: "s", prompt: "q", model: "m" })).text).toBe(SAID);
}, 20000);

it.each(["stdout", "stderr"])("what a program logs is kept with its long dashes whole (%s)", async (to) => {
  const code = `const b = Buffer.from(${JSON.stringify(SAID)}), at = b.indexOf(0xe2) + 1;
    process.${to}.write(b.subarray(0, at)); setTimeout(() => process.${to}.write(b.subarray(at)), 150);`;
  const program = keepLog(spawn(process.execPath, ["-e", code], { stdio: ["ignore", "pipe", "pipe"] }));
  await new Promise((resolve) => program.on("close", resolve));
  expect(program.log()).toBe(SAID);
}, 20000);
