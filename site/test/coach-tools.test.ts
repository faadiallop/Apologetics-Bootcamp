import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// The local bridge's tool server (local/coach-tools.mjs), with a stand-in bridge. Practice rounds of Dec 21, 2026
// (run 50907920026): it asked the bridge whether the coach had spoken since the check before the bridge had read the
// coaching just said, so it refused every end_practice and the coach gave the coaching three or four times. Since
// the refusal was taken out (Dec 22, 2026) it refuses none.

let server: Server | undefined;
afterEach(() => server?.close());

/** A stand-in bridge whose /spoken answers with the ends judged so far, after `lag` asks for each. */
async function bridge(verdicts: boolean[], lag: number): Promise<string> {
  let asked = 0;
  server = createServer((req, res) => {
    asked++;
    const known = verdicts.slice(0, Math.floor(asked / (lag + 1)));
    res.writeHead(200, { "content-type": "application/json" });
    // Until the bridge has read the coaching, it still has the coach just after the check, as in that run.
    res.end(JSON.stringify({ spoken: true, afterCheck: known.length < verdicts.length, ends: known }));
  });
  await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
  const { port } = server.address() as { port: number };
  return `http://127.0.0.1:${port}`;
}

/** Calls end_practice `times` times on a fresh tool server and gives back each reply's text. */
async function ends(url: string, times: number): Promise<string[]> {
  const child = spawn(process.execPath, [join(__dirname, "..", "local", "coach-tools.mjs")], {
    env: { ...process.env, COACH_BRIDGE: url, COACH_RUN: "r1", COACH_TOOLS: "[]", COACH_REPLIES: JSON.stringify({ end_practice: "Noted, unheard.", end_practice_early: "Not yet." }) },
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
        if (replies.length === times) resolve();
      }
    });
  });
  for (let i = 0; i < times; i++) {
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: i + 1, method: "tools/call", params: { name: "end_practice", arguments: {} } }) + "\n");
    // One call at a time, as Claude Code makes them.
    await new Promise((r) => setTimeout(r, 400));
  }
  await done;
  child.kill();
  return replies;
}

// From #390 to #404 the tool server refused an end the bridge judged early; the refusal was taken out (the owner,
// Dec 22, 2026), so it takes every end, and asks the bridge only whether the coach has spoken.
describe("the tool server takes every end", () => {
  it("takes the end once the coach has spoken", async () => {
    expect(await ends(await bridge([false], 3), 1)).toEqual(["Noted."]);
  }, 10000);

  it("takes a second end as it took the first, with no refusal", async () => {
    expect(await ends(await bridge([true, false], 0), 2)).toEqual(["Noted.", "Noted."]);
  }, 10000);
});
