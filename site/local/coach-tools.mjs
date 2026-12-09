// The coach's tools (start_round, end_round and the save tools) as an MCP server, for Claude Code to
// call when the coach runs on the owner's subscription (local/README.md). Started by Claude Code
// itself, one per coach turn, from the config local/coach-bridge.mjs writes; it speaks MCP over
// stdin and stdout, one JSON message per line.
//
// It changes nothing: the bridge reads each call from Claude Code's own output and hands it to the
// Worker, which acts on it as it does on the live site. Here a call only gets its reply. The reply
// is the live site's own when the coach has not yet spoken in this turn; when he has, the live site
// asks him nothing more, so the reply is a bare "Noted." and the bridge passes on nothing he says after it.

import { createInterface } from "node:readline";

const tools = JSON.parse(process.env.COACH_TOOLS || "[]");
const replies = JSON.parse(process.env.COACH_REPLIES || "{}");
const bridge = process.env.COACH_BRIDGE;
const run = process.env.COACH_RUN;

const send = (message) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");

async function spokenYet() {
  try {
    const res = await fetch(`${bridge}/spoken?run=${encodeURIComponent(run)}`);
    return (await res.json()).spoken === true;
  } catch {
    return false;
  }
}

createInterface({ input: process.stdin }).on("line", async (line) => {
  let m;
  try { m = JSON.parse(line); } catch { return; }
  if (m.id === undefined) return; // a notification: nothing to answer
  if (m.method === "initialize")
    return send({ id: m.id, result: { protocolVersion: m.params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "coach", version: "1" } } });
  if (m.method === "tools/list")
    return send({ id: m.id, result: { tools: tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.input_schema })) } });
  if (m.method === "tools/call") {
    const name = m.params?.name;
    const card = m.params?.arguments?.card;
    let text = replies[name] ?? "Unknown tool.";
    if (name === "save_card" && !(typeof card === "string" && card.trim())) text = "The card was empty, so nothing was saved.";
    else if (await spokenYet()) text = name.startsWith("save_") ? "Saved." : "Noted.";
    return send({ id: m.id, result: { content: [{ type: "text", text }] } });
  }
  if (m.method === "ping") return send({ id: m.id, result: {} });
  send({ id: m.id, error: { code: -32601, message: "Method not found" } });
});
