import { createInterface } from "node:readline";

const tools = JSON.parse(process.env.COACH_TOOLS || "[]");
const replies = JSON.parse(process.env.COACH_REPLIES || "{}");
const bridge = process.env.COACH_BRIDGE;
const run = process.env.COACH_RUN;

// Coaching that end_practice carries, which the website says for him (src/anthropic.ts, coachingToSay).
const carriesCoaching = (input) => typeof input?.coaching === "string" && /\p{L}/u.test(input.coaching.replace(/<member>[\s\S]*?(<\/member>|$)/g, ""));

const send = (message) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");

async function spokenState() {
  try {
    const res = await fetch(`${bridge}/spoken?run=${encodeURIComponent(run)}`);
    const body = await res.json();
    return { spoken: body.spoken === true, ends: Array.isArray(body.ends) ? body.ends : [] };
  } catch {
    return { spoken: false, ends: [] };
  }
}

// Whether this end_practice came beside the check, before any coaching, as the bridge judged it in the order the
// coach spoke. The tool can run before the bridge has read that far, so it waits a little for the bridge's verdict,
// and with none counts the end as on time (Dec 21, 2026, run 50907920026: asking at once refused every end).
let endsAnswered = 0;
async function endCameEarly() {
  for (let i = 0; i < 60; i++) {
    const { ends } = await spokenState();
    if (ends.length > endsAnswered) return ends[endsAnswered++] === true;
    await new Promise((r) => setTimeout(r, 50));
  }
  endsAnswered++;
  return false;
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
    if (name === "check_point") {
      try {
        const res = await fetch(`${bridge}/check?run=${encodeURIComponent(run)}`, {
          method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ point: m.params?.arguments?.point ?? "" }),
        });
        text = (await res.json()).text ?? text;
      } catch {}
      return answer(m.id, name, text);
    }
    const early = name === "end_practice" && (await endCameEarly());
    const state = await spokenState();
    // An end called beside the check, before the coaching, is refused (src/anthropic.ts, earlyEnds).
    if (early) text = replies.end_practice_early ?? text;
    else if (name === "save_card" && !(typeof card === "string" && card.trim())) text = "The card was empty, so nothing was saved.";
    else if (state.spoken || (name === "end_practice" && carriesCoaching(m.params?.arguments))) text = name.startsWith("save_") ? "Saved." : "Noted.";
    return answer(m.id, name, text);
  }
  if (m.method === "ping") return send({ id: m.id, result: {} });
  send({ id: m.id, error: { code: -32601, message: "Method not found" } });
});
