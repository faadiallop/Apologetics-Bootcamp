import { createInterface } from "node:readline";

const tools = JSON.parse(process.env.COACH_TOOLS || "[]");
const replies = JSON.parse(process.env.COACH_REPLIES || "{}");
const bridge = process.env.COACH_BRIDGE;
const run = process.env.COACH_RUN;

const send = (message) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");

async function spoken() {
  try {
    const res = await fetch(`${bridge}/spoken?run=${encodeURIComponent(run)}`);
    return (await res.json()).spoken === true;
  } catch {
    return false;
  }
}

// What the tool answered goes into the bridge's record (coach-bridge.mjs, /trace) before the answer is sent, so the
// record has it by the time the coach does; a lost note loses only the record.
async function answer(id, name, text) {
  await fetch(`${bridge}/trace`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ run, name, text }) }).catch(() => {});
  return send({ id, result: { content: [{ type: "text", text }] } });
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
    // The ending's parts are judged by the bridge, by the website's own rule (src/ending-parts.mjs).
    if (name === "answer_last_words" || name === "check_point" || name === "end_practice") {
      try {
        const res = await fetch(`${bridge}/${{ answer_last_words: "answer", check_point: "check", end_practice: "end" }[name]}?run=${encodeURIComponent(run)}`, {
          method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(m.params?.arguments ?? {}),
        });
        text = (await res.json()).text ?? text;
      } catch {}
      return answer(m.id, name, text);
    }
    if (name === "save_card" && !(typeof card === "string" && card.trim())) text = "The card was empty, so nothing was saved.";
    else if (await spoken()) text = name.startsWith("save_") ? "Saved." : "Noted.";
    return answer(m.id, name, text);
  }
  if (m.method === "ping") return send({ id: m.id, result: {} });
  send({ id: m.id, error: { code: -32601, message: "Method not found" } });
});
