import { createInterface } from "node:readline";

const tools = JSON.parse(process.env.COACH_TOOLS || "[]");
const replies = JSON.parse(process.env.COACH_REPLIES || "{}");
const bridge = process.env.COACH_BRIDGE;
const run = process.env.COACH_RUN;

const send = (message) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");

async function spokenState() {
  try {
    const res = await fetch(`${bridge}/spoken?run=${encodeURIComponent(run)}`);
    const body = await res.json();
    return { spoken: body.spoken === true, afterCheck: body.afterCheck === true };
  } catch {
    return { spoken: false, afterCheck: false };
  }
}

createInterface({ input: process.stdin }).on("line", async (line) => {
  let m;
  try { m = JSON.parse(line); } catch { return; }
  if (m.id === undefined) return;
  if (m.method === "initialize")
    return send({ id: m.id, result: { protocolVersion: m.params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "coach", version: "1" } } });
  if (m.method === "tools/list")
    return send({ id: m.id, result: { tools: tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.input_schema })) } });
  if (m.method === "tools/call") {
    const name = m.params?.name;
    const card = m.params?.arguments?.card;
    let text = replies[name] ?? "Unknown tool.";
    if (name === "check_point") {
      try {
        const res = await fetch(`${bridge}/check?run=${encodeURIComponent(run)}`, {
          method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ point: m.params?.arguments?.point ?? "" }),
        });
        text = (await res.json()).text ?? text;
      } catch {}
      return send({ id: m.id, result: { content: [{ type: "text", text }] } });
    }
    const state = await spokenState();
    // An end called beside the check, before the coaching, is refused (src/anthropic.ts, earlyEnds).
    if (name === "end_practice" && state.afterCheck) text = replies.end_practice_early ?? text;
    else if (name === "save_card" && !(typeof card === "string" && card.trim())) text = "The card was empty, so nothing was saved.";
    else if (state.spoken) text = name.startsWith("save_") ? "Saved." : "Noted.";
    return send({ id: m.id, result: { content: [{ type: "text", text }] } });
  }
  if (m.method === "ping") return send({ id: m.id, result: {} });
  send({ id: m.id, error: { code: -32601, message: "Method not found" } });
});
