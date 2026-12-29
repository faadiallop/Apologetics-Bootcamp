import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Window } from "happy-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashCode } from "../src/auth";
import worker from "../src/index";
import type { Env } from "../src/index";
import { CHECKED, coachRequest, coachWith } from "../src/anthropic";
import type { CoachResponse } from "../src/anthropic";
import { json } from "./page-harness";
import { oneOf } from "./wordings";

// Blueprint #511, T8, D5: an answer of the coach's own is given like any other, and each one is kept where the owner can
// read it (C22 to C24).

const OWNER = "o".repeat(40);
const CODE = "TRAINEE-CODE-0001";
const SITE = "https://site.test";
const MOMENT = "Jesus got tired and fell asleep in the boat, so how can he be God?";

// ---- the coach, as Anthropic's API answers it ----
type Block = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: object };
function answered(blocks: Block[]) {
  const events: [string, object][] = [["message_start", { message: { id: "m", type: "message", role: "assistant", model: "claude-sonnet-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 1 } } }]];
  blocks.forEach((b, index) => {
    if (b.type === "text") events.push(["content_block_start", { index, content_block: { type: "text", text: "" } }], ["content_block_delta", { index, delta: { type: "text_delta", text: b.text } }]);
    else events.push(["content_block_start", { index, content_block: { type: "tool_use", id: b.id, name: b.name, input: {} } }], ["content_block_delta", { index, delta: { type: "input_json_delta", partial_json: JSON.stringify(b.input) } }]);
    events.push(["content_block_stop", { index }]);
  });
  events.push(["message_delta", { delta: { stop_reason: blocks.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn", stop_sequence: null }, usage: { output_tokens: 5 } }], ["message_stop", {}]);
  return new Response(events.map(([type, body]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...body })}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
}
const use = (name: string, input: object): Block => ({ type: "tool_use", id: "t" + Math.random().toString(36).slice(2), name, input });

const none = { claim: MOMENT, row: 0, row_says: "", next_words: "", answer: "", try_saying: "Ask him what he means by tired.", moved: "", moved_then: "" };
const own = (rests_on: string, extra: object = {}) => ({ ...none, own_answer: "He took on a human body, so he could be tired and still be the one who stills the storm.", rests_on, ...extra });
const END = use("end_practice", { worked: "What would count as an answer for you?", next_topic: "jesus-god", next_member: "Academic" });

// ---- the site ----
let db: DatabaseSync;
let env: Env;
let plays: Block[][];
let breakOwnTable = false;

beforeEach(async () => {
  db = new DatabaseSync(":memory:");
  db.exec(readFileSync("schema.sql", "utf8"));
  db.exec("DROP TABLE IF EXISTS own_answers");
  db.prepare("INSERT INTO users (id, name, code_hash, active, created_at) VALUES ('u1', 'Ann', ?, 1, 0)").run(await hashCode(CODE));
  const statement = (sql: string, args: unknown[] = []): unknown => {
    if (breakOwnTable && /own_answers/.test(sql)) throw new Error("no room for it");
    return {
      bind: (...given: unknown[]) => statement(sql, given),
      first: async () => db.prepare(sql).get(...(args as never[])) ?? null,
      all: async () => ({ results: db.prepare(sql).all(...(args as never[])) }),
      run: async () => {
        // D1 gives back the rows of a statement in a batch, too.
        const s = db.prepare(sql);
        if (s.columns().length) return { results: s.all(...(args as never[])), meta: { changes: 0 } };
        return { results: [], meta: { changes: Number(s.run(...(args as never[])).changes) } };
      },
    };
  };
  env = {
    DB: {
      prepare: (sql: string) => statement(sql),
      batch: async (all: { run(): Promise<unknown> }[]) => { const done = []; for (const s of all) done.push(await s.run()); return done; },
    },
    OWNER_TOKEN: OWNER, ANTHROPIC_API_KEY: "a-key", TURNS_PER_MINUTE: "9999", HEARING: "whisper",
  } as unknown as Env;
  breakOwnTable = false;
  plays = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-23T15:00:00Z"));
  vi.stubGlobal("fetch", async () => answered(plays.shift() ?? [{ type: "text", text: "More." }]));
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const waiting: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => waiting.push(p), passThroughOnException() {} } as unknown as ExecutionContext;
const ask = (path: string, as: string | null, body?: object) =>
  worker.fetch(new Request(SITE + path, { method: body ? "POST" : "GET", headers: { ...(as ? { authorization: "Bearer " + as } : {}), "content-type": "application/json" }, body: body && JSON.stringify(body) }), env, ctx);

type Ended = { status: number; session_id?: string; reply: string; practice_end?: { worked: string }; [k: string]: unknown };
async function turn(as: string, body: object): Promise<Ended> {
  const res = await ask("/api/turn", as, { group: "islam", ...body });
  const events = await res.text();
  await Promise.all(waiting.splice(0));
  const end = events.split("\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)) as { end?: Ended }).find((e) => e.end)?.end;
  if (!end) throw new Error("the turn sent no end: " + events);
  return end;
}

/** A practice in which the member raises a moment, the trainee answers twice, and the coach ends it giving his own answer. */
async function practised(opts: { as?: string; member?: string; says?: string[]; claim?: object } = {}) {
  const as = opts.as ?? CODE;
  const [first, second] = opts.says ?? ["I'm Grace. That is a fair question.", "What would count as an answer for you?"];
  plays = [[{ type: "text", text: `You are at a stall. Here's Yusuf. <member>${opts.member ?? MOMENT}</member>` }]];
  const begun = await turn(as, { practice: { topic: "any" } });
  plays = [[{ type: "text", text: "<member>Then answer it, please.</member>" }]];
  await turn(as, { session_id: begun.session_id, text: first });
  plays = [[use("answer_last_words", { reply: "I would need to think about that." })], [use("check_point", opts.claim ?? own("John 1:14")), END]];
  return turn(as, { session_id: begun.session_id, text: second });
}
const kept = () => { try { return db.prepare("SELECT * FROM own_answers ORDER BY id").all() as Record<string, unknown>[]; } catch { return []; } };

describe("C23: the Worker makes the own_answers table, so schema.sql holds none and the release needs no database step", () => {
  it("leaves the table out of schema.sql", () => {
    expect(readFileSync("schema.sql", "utf8")).not.toMatch(/own_answers/);
  });
});

describe("C22: an answer of the coach's own is given as an answer to have ready", () => {
  const tools = new Set(coachRequest("islam", "practice").tools.map((t) => t.name));
  const history = [
    { role: "assistant" as const, content: `<member>${MOMENT}</member>` },
    { role: "user" as const, content: "That is a fair question." },
    { role: "assistant" as const, content: "<member>Then answer it, please.</member>" },
    { role: "user" as const, content: "What would count as an answer for you?" },
  ];
  it("says it in the words of any answer to have ready, and never that the trainee left it out", async () => {
    const reply = (b: object) => ({ model: "m", usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: "tool_use", content: [b] }) as unknown as CoachResponse;
    const calls = [use("answer_last_words", { reply: "I would need to think about that." }), use("check_point", own("John 1:14")), END];
    let n = 0;
    const got = await coachWith(() => {}, tools, "islam", async () => reply(calls[n++]), async () => []).coach(history, () => {});
    expect(got.text).toMatch(new RegExp(oneOf("ready")));
    expect(got.text).toContain("human body");
    expect(got.text).not.toMatch(/left out|leave out|you missed|did not say/i);
    expect(got.text).not.toContain(CHECKED.noBasis.split("[")[0]);
  });
});

describe("C23: each answer of his own that is spoken is kept once, with nothing of the trainee's", () => {
  it("makes the table itself, and keeps the date, the group, the member's line, the answer, the line to say and what it rests on", async () => {
    const end = await practised();
    expect(end.status).toBe(200);
    expect(end.reply).toContain("human body");
    const rows = kept();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      day: "2026-12-23", grp: "islam", member_line: MOMENT,
      answer: "He took on a human body, so he could be tired and still be the one who stills the storm.",
      try_saying: "Ask him what he means by tired.",
    });
    expect(String(rows[0].rests_on)).toContain("John 1:14");
  });

  it("keeps none of the trainee's lines, name or account", async () => {
    await practised();
    const everything = JSON.stringify(kept());
    expect(Object.keys(kept()[0]).sort()).toEqual(["answer", "day", "grp", "id", "member_line", "rests_on", "try_saying"]);
    for (const trainee of ["Ann", "Grace", "fair question", "What would count", "u1", CODE]) expect(everything).not.toContain(trainee);
  });

  it("takes a trainee's name out of the member's line", async () => {
    const claim = own("John 1:14", { claim: `Grace, ${MOMENT}` });
    await practised({ member: `Grace, ${MOMENT}`, claim });
    expect(kept()[0].member_line).toBe(MOMENT);
  });

  it("keeps nothing for a moment given no answer", async () => {
    await practised({ claim: { ...none, own_answer: "", rests_on: "" } });
    expect(kept()).toHaveLength(0);
    await practised({ claim: own("") });
    expect(kept()).toHaveLength(0);
  });

  it("still speaks the coaching, and the log says so, when it can't be kept", async () => {
    breakOwnTable = true;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const end = await practised();
    expect(end.status).toBe(200);
    expect(end.reply).toContain("human body");
    expect(error.mock.calls.map((c) => String(c[0])).join("\n")).toMatch(/own answer not kept/);
  });
});

describe("C24: the owner reads the newest hundred, and no one else", () => {
  const put = (n: number) => {
    db.exec(`CREATE TABLE IF NOT EXISTS own_answers (id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL, grp TEXT NOT NULL, member_line TEXT NOT NULL, answer TEXT NOT NULL, try_saying TEXT NOT NULL, rests_on TEXT NOT NULL)`);
    const insert = db.prepare("INSERT INTO own_answers (day, grp, member_line, answer, try_saying, rests_on) VALUES ('2026-12-23', 'islam', ?, ?, 'Try it.', 'John 1:14')");
    for (let i = 1; i <= n; i++) insert.run("Line " + i, "Answer " + i);
  };
  type Listed = { answers: { day: string; group: string; member_line: string; answer: string; try_saying: string; rests_on: string }[] };

  it("lists the newest hundred, newest first", async () => {
    put(130);
    const { answers } = (await (await ask("/api/admin/own-answers", OWNER)).json()) as Listed;
    expect(answers).toHaveLength(100);
    expect(answers[0]).toEqual({ day: "2026-12-23", group: "islam", member_line: "Line 130", answer: "Answer 130", try_saying: "Try it.", rests_on: "John 1:14" });
    expect(answers[99].member_line).toBe("Line 31");
  });

  it("lists none, with no error, before the first is kept", async () => {
    const res = await ask("/api/admin/own-answers", OWNER);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ answers: [] });
  });

  it("refuses anyone who isn't the owner, and shows no one's answers", async () => {
    put(3);
    for (const as of [CODE, null, "wrong-code"]) {
      const res = await ask("/api/admin/own-answers", as);
      expect([401, 403]).toContain(res.status);
      expect(JSON.stringify(await res.json())).not.toContain("Answer");
    }
  });

  async function page(answers: object[]) {
    const window = new Window({ url: SITE + "/admin", settings: { enableJavaScriptEvaluation: true, suppressInsecureJavaScriptEnvironmentWarning: true, disableJavaScriptFileLoading: true, handleDisabledFileLoadingAsSuccess: true } });
    window.sessionStorage.setItem("owner-token", OWNER);
    const usd = { site_month: 1, site_today: 1, you_month: 1, you_today: 1 };
    (window as unknown as Record<string, unknown>).fetch = async (path: string) =>
      json(path === "/api/status" ? { spent_usd: usd, limits_usd: usd, paused: false } : path === "/api/admin/users" ? { users: [] } : path === "/api/admin/own-answers" ? { answers } : { signins: [] });
    window.document.write(readFileSync("public/admin.html", "utf8"));
    await new Promise((r) => setTimeout(r, 30));
    const box = window.document.querySelector("#ownAnswers") as unknown as { textContent: string; children: { length: number }; innerHTML: string } | null;
    const got = { text: box?.textContent ?? "", html: box?.innerHTML ?? "" };
    await window.happyDOM.close();
    return got;
  }

  it("shows each as plain text on the owner's page, in the order the endpoint gives", async () => {
    const got = await page([
      { day: "2026-12-23", group: "islam", member_line: "Line <b>2</b>", answer: "Answer 2", try_saying: "Try 2.", rests_on: "John 1:14\nrow 36" },
      { day: "2026-12-22", group: "atheism", member_line: "Line 1", answer: "Answer 1", try_saying: "Try 1.", rests_on: "Genesis 1:1" },
    ]);
    expect(got.text.indexOf("Answer 2")).toBeGreaterThan(-1);
    expect(got.text.indexOf("Answer 2")).toBeLessThan(got.text.indexOf("Answer 1"));
    for (const part of ["2026-12-23", "islam", "Line <b>2</b>", "Try 2.", "John 1:14", "row 36", "atheism", "Genesis 1:1"]) expect(got.text).toContain(part);
    expect(got.html).not.toContain("<b>2</b>");
  });

  it("says when none is kept yet", async () => {
    expect((await page([])).text).toMatch(/none|no answers/i);
  });
});
