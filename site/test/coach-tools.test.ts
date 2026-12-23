import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// The local bridge's tool server (local/coach-tools.mjs), with a stand-in bridge. The ending's parts, check_point and
// end_practice, are judged by the bridge by the website's own rule (src/ending-parts.mjs), so the tool server hands
// them over as they come and answers with what the bridge says. It once polled the bridge for its verdict on each end
// instead (Dec 21, 2026, run 50907920026), which this replaces.

const servers: Server[] = [];
afterEach(() => servers.splice(0).forEach((s) => s.close()));

/** A stand-in bridge that answers /check and /end with what it was sent, and /spoken with spoken. */
async function bridge(spoken: boolean, got: { path: string; body: unknown }[]): Promise<string> {
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const path = new URL(req.url!, "http://x").pathname;
    if (path === "/trace") { res.writeHead(204); return res.end(); }
    got.push({ path, body: raw ? JSON.parse(raw) : null });
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(path === "/spoken" ? { spoken } : { text: `judged at ${path}` }));
  });
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as { port: number };
  return `http://127.0.0.1:${port}`;
}

/** Calls each tool in turn on a fresh tool server and gives back each reply's text. */
async function call(url: string, calls: [string, Record<string, unknown>][]): Promise<string[]> {
  const child = spawn(process.execPath, [join(__dirname, "..", "local", "coach-tools.mjs")], {
    env: { ...process.env, COACH_BRIDGE: url, COACH_RUN: "r1", COACH_TOOLS: "[]", COACH_REPLIES: JSON.stringify({ start_practice: "Noted, unheard." }) },
    stdio: ["pipe", "pipe", "inherit"],
  });
  const replies: string[] = [];
  let held = "";
  const done = new Promise<void>((resolve) => {
    child.stdout.on("data", (d) => {
      held += d;
      let at;
      while ((at = held.indexOf("\n")) >= 0) {
        const line = held.slice(0, at);
        held = held.slice(at + 1);
        replies.push(JSON.parse(line).result.content[0].text);
        if (replies.length === calls.length) resolve();
      }
    });
  });
  for (const [i, [name, args]] of calls.entries())
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: i + 1, method: "tools/call", params: { name, arguments: args } }) + "\n");
  await done;
  child.kill();
  return replies;
}

describe("the tool server", () => {
  it("hands the ending's parts to the bridge and answers with its judgement", async () => {
    const got: { path: string; body: unknown }[] = [];
    const url = await bridge(true, got);
    const end = { reply_to_them: "", worked: "Which one?" };
    expect(await call(url, [["check_point", { point: "A point of his." }], ["end_practice", end]])).toEqual(["judged at /check", "judged at /end"]);
    expect(got).toEqual([{ path: "/check", body: { point: "A point of his." } }, { path: "/end", body: end }]);
  }, 10000);

  it("answers any other tool with its reply, or Noted once he has spoken", async () => {
    expect(await call(await bridge(false, []), [["start_practice", {}]])).toEqual(["Noted, unheard."]);
    expect(await call(await bridge(true, []), [["start_practice", {}]])).toEqual(["Noted."]);
  }, 10000);
});
