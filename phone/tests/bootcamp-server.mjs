// The boot camp's page on this machine, with stand-ins for the site's answers: nothing reaches the live site or a paid model.
// The site's own relay (site/src/stream.ts) runs here; only the speech model behind it is stood in for: it takes any
// sound as WORDS, and ends a turn after two seconds of silence.
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { relay } from "../../site/src/stream.ts";

const publicDir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "site", "public");
const types = { ".html": "text/html", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json", ".js": "text/javascript" };
export const WORDS = "How do you know it was changed";

const status = { name: "Sam", owner: false, hearing: "flux", allowance: true, paused: false,
  spent_usd: { you_today: 0.4, you_month: 2, site_today: 1, site_month: 20 }, limits_usd: { you_today: 1.25, you_month: 21, site_today: 4, site_month: 105 } };
const card = { v: 1, group: "islam", started_at: "2026-11-03", stage: "foundation", beginner: true, next: "Finish the lesson on how to carry yourself.",
  lessons: [{ id: "scripture_on_error", passes_in_row: 2, passes_needed: 2 }], stopped_in: { kind: "lesson", id: "carry_yourself", progress: "part_way" },
  tactics: [], hard_tactics: [], last_round: null, on_topic: null, personas: [1, 2, 3].map((level) => ({ level, passed: false })),
  milestones: { street_ready: null, capable: null, master: null }, rapid_fire: null, real_conversations: 0, coaching: { passes_in_row: 0, trainees_debriefed: 0 },
  bridge: { gospel_in_row: 0, crossing_hits_last5: 0, full_passes: 0 }, passages: [], new_objections: [] };
const cards = { groups: { islam: { fields: card, saved_at: Date.now() - 864e5, last_turn_at: Date.now() - 864e5 },
  "jehovahs-witnesses": null, "jewish-people": null, atheism: null, "icon-veneration": null, "latter-day-saints": null } };

export async function serveBootcamp(port = 8787) {
  const site = { turns: [], sound: [], close: () => { sockets.close(); server.closeAllConnections(); server.close(); } };
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, "http://x").pathname;
    const json = (body, code = 200) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
    if (path.startsWith("/api/")) {
      const parts = [];
      for await (const part of req) parts.push(part);
      const body = Buffer.concat(parts);
      if (path === "/api/signin") return json({ name: "Sam", owner: false });
      if (path === "/api/status") return json(status);
      if (path === "/api/cards") return json(cards);
      if (path === "/api/session") return json({ group: "islam" });
      if (path === "/api/turn") {
        site.turns.push(JSON.parse(body.toString()));
        const say = site.turns.length === 1 ? "Welcome back. What would you ask him?" : "Go on.";
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(`data: ${JSON.stringify({ say })}\n\n`);
        return res.end(`data: ${JSON.stringify({ end: { status: 200, session_id: "s1", reply: say } })}\n\n`);
      }
      return json({ error: "Not found." }, 404);
    }
    const file = join(publicDir, path === "/" ? "index.html" : path);
    if (!file.startsWith(publicDir) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": types[extname(file)] ?? "text/plain" });
    res.end(readFileSync(file));
  });
  const sockets = new WebSocketServer({ server, path: "/api/listen-stream" });
  sockets.on("connection", (ws) => {
    const socketOf = (on) => {
      const handlers = { message: [], close: [], error: [] };
      return { ...on, addEventListener: (type, f) => handlers[type].push(f), fire: (type, data) => handlers[type].forEach((f) => f({ data })) };
    };
    const client = socketOf({ send: (d) => ws.send(d), close: () => ws.close() });
    let words = "", silence = 0;
    const model = socketOf({ close() {}, send(sound) {
      if (typeof sound === "string") return;
      const samples = Buffer.from(sound);
      site.sound.push(samples);
      const loud = new Int16Array(sound).some((v) => Math.abs(v) > 600);
      silence = loud ? 0 : silence + sound.byteLength / 32;
      const says = (event) => model.fire("message", JSON.stringify({ event, transcript: words }));
      if (loud) { const first = !words; words = WORDS; says(first ? "StartOfTurn" : "Update"); }
      if (words && silence >= 2000) says("EndOfTurn");
    } });
    relay(client, async () => ({ upstream: model, spent: async () => {} }));
    ws.on("message", (data, binary) => client.fire("message", binary ? new Uint8Array(data).buffer : data.toString()));
    ws.on("close", () => client.fire("close"));
  });
  await new Promise((r) => server.listen(port, r));
  return site;
}
