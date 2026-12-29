import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashCode } from "../src/auth";
import { freshCard } from "../src/card";
import worker from "../src/index";
import { aheadLevel } from "../src/stream";
import type { Env } from "../src/index";

// Blueprint #554, T2: the site asks the coach before it is sure that the trainee has finished (C4 to C9), through the
// Worker's hearing socket, with stand-ins for the hearing, the coach and the database.

const SCHEMA = readFileSync("schema.sql", "utf8");
const OWNER = "o".repeat(40);
const CODE = "TRAINEE-CODE-0001";
const SITE = "https://site.test";
const ON = "training=0.5 practice=0.5";
const HELD = "Jesus is not God";
const FINAL = "Jesus is not God.";
const REPLY = "Ask him what John 1:1 says.";

class FakeSocket {
  binaryType = "blob";
  sent: unknown[] = [];
  closed = false;
  private handlers: Record<string, ((e: { data?: unknown }) => void)[]> = {};
  accept() {}
  send(data: unknown) { if (this.closed) throw new Error("closed"); this.sent.push(data); this.onsend?.(data); }
  onsend?: (data: unknown) => void;
  close() { if (this.closed) return; this.closed = true; this.fire("close"); }
  addEventListener(type: string, handler: (e: { data?: unknown }) => void) { (this.handlers[type] ??= []).push(handler); }
  fire(type: string, data?: unknown) { for (const h of this.handlers[type] ?? []) h({ data }); }
  said() { return this.sent.filter((d): d is string => typeof d === "string").map((d) => JSON.parse(d) as Record<string, any>); }
}

// Node's Response takes no status 101, which a Worker answers a socket with.
class WorkersResponse extends Response {
  #switching: boolean;
  constructor(body?: BodyInit | null, init?: ResponseInit) {
    const switching = init?.status === 101;
    super(body, switching ? { ...init, status: 200 } : init);
    this.#switching = switching;
  }
  get status() { return this.#switching ? 101 : super.status; }
}

// What the coach says, as Anthropic streams it.
const answered = (text: string, input = 100) => {
  const events: [string, object][] = [
    ["message_start", { message: { id: "m", type: "message", role: "assistant", model: "claude-sonnet-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: input, output_tokens: 1 } } }],
    ["content_block_start", { index: 0, content_block: { type: "text", text: "" } }],
    ["content_block_delta", { index: 0, delta: { type: "text_delta", text } }],
    ["content_block_stop", { index: 0 }],
    ["message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 5 } }],
    ["message_stop", {}],
  ];
  return new Response(events.map(([type, body]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...body })}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
};
// A call of a tool with no words before it, after which the coach is asked again for what he has to say.
const calledTool = () => {
  const events: [string, object][] = [
    ["message_start", { message: { id: "m", type: "message", role: "assistant", model: "claude-sonnet-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100_000, output_tokens: 1 } } }],
    ["content_block_start", { index: 0, content_block: { type: "tool_use", id: "t", name: "save_card", input: {} } }],
    ["content_block_delta", { index: 0, delta: { type: "input_json_delta", partial_json: JSON.stringify({ card: "A card." }) } }],
    ["content_block_stop", { index: 0 }],
    ["message_delta", { delta: { stop_reason: "tool_use", stop_sequence: null }, usage: { output_tokens: 5 } }],
    ["message_stop", {}],
  ];
  return new Response(events.map(([type, body]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...body })}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
};
const failing = () => new Response(JSON.stringify({ type: "error", error: { type: "api_error", message: "no" } }), { status: 500, headers: { "content-type": "application/json", "x-should-retry": "false" } });

let db: DatabaseSync;
let env: Env;
let page: FakeSocket;
let model: FakeSocket;
// What the coach was asked, and how he answers each asking.
let asked: { messages: unknown[] }[] = [];
let coach: () => Response | Promise<Response>;
// The time every trip to the database takes, and every answer of the coach's.
let tripMs = 0;
let trips = 0;
const waiting: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => waiting.push(p), passThroughOnException() {} } as unknown as ExecutionContext;
// Until the database and the coach have been left alone for a moment, so that a slow machine is given longer.
const settle = async () => {
  for (let before = ""; before !== `${trips} ${asked.length}`; ) {
    before = `${trips} ${asked.length}`;
    await new Promise((r) => setTimeout(r, 30));
  }
};
// A first run on a cold machine has taken longer than the usual limits.
vi.setConfig({ testTimeout: 20_000, hookTimeout: 30_000 });
const trip = async () => { trips++; if (tripMs) await new Promise((r) => setTimeout(r, tripMs)); };
const done = async () => { for (let i = 0; i < 3; i++) { await settle(); await Promise.all(waiting.splice(0)); } };

const state = (more: object = {}) => JSON.stringify({ lines: [{ speaker: "trainee", text: "EARLIER WORDS" }, { speaker: "coach", text: "EARLIER ANSWER" }], roundStart: null, mode: "training", header: "[Site note: HEADER]\n\n", ...more });
const addSession = (id: string, more: object = {}, at = Date.now() - 60_000) =>
  db.prepare("INSERT INTO sessions (id, user_id, grp, state, turns, cost_micros, created_at, updated_at) VALUES (?, 'u1', 'islam', ?, 1, 0, ?, ?)").run(id, state(more), at, at);

// The sitting that is open in the session, without which his words would start a new one.
const addSitting = (session: string, turns = 1) => {
  const at = Date.now() - 60_000;
  db.prepare("INSERT INTO sittings (user_id, session_id, mode, day, started_at, last_at, turns, cost_micros) VALUES ('u1', ?, 'training', ?, ?, ?, ?, 0)")
    .run(session, new Date().toISOString().slice(0, 10), at, at, turns);
};

beforeEach(async () => {
  db = new DatabaseSync(":memory:");
  db.exec(SCHEMA);
  db.prepare("INSERT INTO users (id, name, code_hash, active, created_at) VALUES ('u1', 'Ann', ?, 1, 0)").run(await hashCode(CODE));
  addSession("s1");
  db.prepare("INSERT INTO cards (session_id, user_id, grp, body, fields, saved_at) VALUES ('old', 'u1', 'islam', 'THE CARD', ?, ?)")
    .run(JSON.stringify(freshCard("islam", "2026-12-20")), Date.now() - 100_000);
  addSitting("s1");
  const statement = (sql: string, args: unknown[] = []) => {
    const all = () => ({ results: db.prepare(sql).all(...(args as never[])), meta: { changes: 0 } });
    const run = () => ({ results: [], meta: { changes: Number(db.prepare(sql).run(...(args as never[])).changes) } });
    return {
      inBatch: () => (/^\s*(SELECT|WITH)\b/i.test(sql) ? all() : run()),
      bind: (...given: unknown[]): unknown => statement(sql, given),
      first: async () => (await trip(), db.prepare(sql).get(...(args as never[])) ?? null),
      all: async () => (await trip(), all()),
      run: async () => (await trip(), run()),
    };
  };
  const DB = {
    prepare: (sql: string) => statement(sql),
    batch: async (all: ReturnType<typeof statement>[]) => (await trip(), all.map((s) => s.inBatch())),
  };
  env = {
    DB, OWNER_TOKEN: OWNER, ANTHROPIC_API_KEY: "a-key", HEARING: "flux", ASK_AHEAD: ON, TURNS_PER_MINUTE: "9999",
    AI: { run: async () => ({ webSocket: model }) },
  } as unknown as Env;
  asked = [];
  coach = () => answered(REPLY);
  tripMs = 0;
  trips = 0;
  vi.stubGlobal("fetch", async (_url: unknown, init: { body: string }) => {
    asked.push(JSON.parse(init.body));
    return coach();
  });
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => {
  page?.close();
  await done();
  vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks();
});

// The page opens the hearing socket and says who it is and that it can take a reply.
async function listen(session = "s1", hello: object = {}, site = SITE) {
  model = new FakeSocket();
  vi.stubGlobal("WebSocketPair", class { 0 = new FakeSocket(); 1 = new FakeSocket(); constructor() { page = this[1]; } });
  const usual = Response;
  vi.stubGlobal("Response", WorkersResponse);
  await worker.fetch(new Request(site + "/api/listen-stream", { headers: { upgrade: "websocket" } }), env, ctx);
  vi.stubGlobal("Response", usual);
  page.fire("message", JSON.stringify({ token: CODE, session_id: session, ahead: true, tz: "UTC", ...hello }));
  page.fire("message", new ArrayBuffer(2560));
  await vi.waitFor(() => expect(model.sent.length).toBe(1), { timeout: 4000, interval: 1 });
  says("", 0.01, "StartOfTurn");
}
const says = (transcript: string, sure: number, event = "Update") =>
  model.fire("message", JSON.stringify({ event, transcript, end_of_turn_confidence: sure, audio_window_end: 2 }));
const ends = (transcript: string) => says(transcript, 0.95, "EndOfTurn");
const coachAsked = (times = 1) => vi.waitFor(() => expect(asked.length).toBe(times), { timeout: 3000, interval: 1 });
// What the page is sent from the end of his answer: the word, and the reply where there is one.
const told = () => page.said().filter((m) => m.type !== "speech");
async function endAndHear(words = FINAL) {
  ends(words);
  await vi.waitFor(() => expect(told().length).toBeGreaterThan(0), { timeout: 3000, interval: 1 });
  await settle();
}
const took = (more: object = {}) => page.fire("message", JSON.stringify({ type: "took", ...more }));
const rows = (sql: string) => db.prepare(sql).all() as Record<string, any>[];
const usage = () => rows("SELECT role, cost_micros FROM usage WHERE role != 'listen' ORDER BY id");
const saved = () => JSON.parse(rows("SELECT state FROM sessions WHERE id = 's1'")[0]!.state) as { lines: { speaker: string; text: string }[] };

describe("C4: the held reply is used only if what it rests on still stands", () => {
  async function heldThen(change: () => void, words = FINAL) {
    await listen();
    says(HELD, 0.6);
    await coachAsked();
    await settle();
    change();
    await endAndHear(words);
  }

  it("sends the word and then the held reply, when only capitals and punctuation have changed", async () => {
    await heldThen(() => {}, "jesus is not God!");
    expect(told()).toEqual([{ type: "heard", text: "jesus is not God!", reply: true }, { say: REPLY }]);
    expect(asked.length).toBe(1);
  });

  it("uses it though the coaching made ready was written into the session meanwhile", async () => {
    await heldThen(() => db.prepare("UPDATE sessions SET state = ? WHERE id = 's1'").run(state({ preparing: 5, prepared: "{}" })));
    expect(told()[0]!.reply).toBe(true);
  });

  const changes: [string, () => void, string?][] = [
    ["the final words are others", () => {}, "Jesus is not a god"],
    ["he is no longer signed in", () => db.exec("UPDATE users SET active = 0")],
    ["training is paused", () => db.exec("INSERT INTO settings (key, value) VALUES ('kill', '1')")],
    ["a limit is reached", () => db.exec(`INSERT INTO usage (user_id, session_id, day, at, role, model, cost_micros) VALUES ('u1', 's1', '${new Date().toISOString().slice(0, 10)}', 0, 'listen', 'x', 900000000)`)],
    ["a newer session of the same training has begun", () => addSession("s2", { first: "s1" }, Date.now())],
    ["a newer training has begun", () => addSession("s3", {}, Date.now())],
    ["the saved conversation has changed", () => db.prepare("UPDATE sessions SET state = ? WHERE id = 's1'").run(state({ lines: [{ speaker: "trainee", text: "OTHER" }] }))],
    ["his card has changed", () => db.exec("UPDATE cards SET body = 'ANOTHER CARD'")],
    ["only the fields of his card have changed", () => db.prepare("UPDATE cards SET fields = ?").run(JSON.stringify(freshCard("islam", "2026-12-19")))],
    ["the sitting has closed", () => db.exec("UPDATE sittings SET closed_at = 1")],
    ["the sitting has gone idle and a new one would start", () => db.exec("UPDATE sittings SET last_at = 1")],
    ["the coach was told otherwise of the sitting's end", () => db.exec("UPDATE sittings SET turns = 37")],
  ];
  it.each(changes)("sends only the words when %s", async (_name, change, words) => {
    await heldThen(change, words);
    expect(told()).toEqual([{ type: "heard", text: words ?? FINAL }]);
    expect(page.closed).toBe(true);
  });
});

// A reply held for his words, with the end of his answer come and the reply on its way to the page.
async function replied() {
  await listen();
  says(HELD, 0.6);
  await coachAsked();
  await settle();
  await endAndHear();
}

describe("C5: a held reply is saved once, and only after the page has said that it took it", () => {
  const nothingSavedBut = () => {
    expect(saved().lines.length).toBe(2);
    expect(rows("SELECT turns FROM sittings")).toEqual([{ turns: 1 }]);
    expect(rows("SELECT turns FROM sessions WHERE id = 's1'")).toEqual([{ turns: 1 }]);
    expect(usage().length).toBe(1);
    expect(usage()[0]!.cost_micros).toBeGreaterThan(0);
  };
  const savedWhole = () => {
    const lines = saved().lines;
    expect(lines.length).toBe(4);
    expect(lines[2]!.text.startsWith(FINAL)).toBe(true);
    expect(lines[3]).toEqual({ speaker: "coach", text: REPLY });
    expect(rows("SELECT turns FROM sittings")).toEqual([{ turns: 2 }]);
    expect(rows("SELECT turns FROM sessions WHERE id = 's1'")).toEqual([{ turns: 2 }]);
    expect(usage().map((u) => u.role)).toEqual(["coach"]);
  };

  it("saves it with the final words and the page's wait and voice, once the page has taken it", async () => {
    await replied();
    expect(saved().lines.length).toBe(2);
    expect(usage()).toEqual([]);
    took({ wait_ms: 1234, voice: "browser", voice_why: "failed" });
    await done();
    expect(told().at(-1)).toEqual({ end: expect.objectContaining({ status: 200, session_id: "s1", reply: REPLY }) });
    expect(page.closed).toBe(true);
    savedWhole();
    expect(rows("SELECT ms FROM waits_from_last_word").map((r) => r.ms)).toEqual([1234]);
    const logged = vi.mocked(console.log).mock.calls.map(([l]) => JSON.parse(String(l))).find((l) => l.event === "turn");
    expect(logged).toMatchObject({ previous_wait_ms: 1234, previous_voice: "browser", previous_voice_why: "failed" });
  });

  it("saves it once when the page's word comes twice", async () => {
    await replied();
    took();
    took();
    await done();
    savedWhole();
    expect(told().filter((m) => m.end).length).toBe(1);
  });

  it("saves it when the connection closes after the page has taken it", async () => {
    await replied();
    took();
    page.close();
    await done();
    savedWhole();
  });

  it("saves only the cost when the connection closes before", async () => {
    await replied();
    page.close();
    await done();
    nothingSavedBut();
  });

  it("saves only the cost and closes when the page's word hasn't come in fifteen seconds", async () => {
    await listen();
    says(HELD, 0.6);
    await coachAsked();
    await settle();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    ends(FINAL);
    await vi.advanceTimersByTimeAsync(14_000);
    expect(told().some((m) => m.say)).toBe(true);
    expect(page.closed).toBe(false);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(page.closed).toBe(true);
    vi.useRealTimers();
    took();
    await done();
    nothingSavedBut();
  });

  it("ends without a reply when the coach fails after the check and before his first word", async () => {
    let fail: () => void = () => {};
    coach = () => new Promise<Response>((r) => (fail = () => r(failing())));
    await replied();
    expect(told()).toEqual([{ type: "heard", text: FINAL, reply: true }]);
    fail();
    await done();
    expect(told().length).toBe(1);
    expect(page.closed).toBe(true);
    expect(saved().lines.length).toBe(2);
  });

  it("sends the reply as it comes, when he has not finished it at the end of the answer", async () => {
    let answer: () => void = () => {};
    coach = () => new Promise<Response>((r) => (answer = () => r(answered(REPLY))));
    await replied();
    expect(told()).toEqual([{ type: "heard", text: FINAL, reply: true }]);
    answer();
    await settle();
    expect(told().at(-1)).toEqual({ say: REPLY });
    took();
    await done();
    savedWhole();
  });
});

describe("C6: at most three replies are begun in one answer, and none where none may be", () => {
  const run = async (...words: string[]) => {
    for (const w of words) {
      says(w, 0.6);
      await settle();
    }
  };
  const sessionWith = (more: object) => db.prepare("UPDATE sessions SET state = ? WHERE id = 's1'").run(state(more));

  it("begins three for words that keep changing, and no fourth", async () => {
    await listen();
    await run("one", "one two", "one two three", "one two three four", "one two three four five");
    expect(asked.length).toBe(3);
  });

  it("counts a failed try among the three, and does not try the same words again", async () => {
    coach = failing;
    await listen();
    // The first words come back with fewer than three tries made, so only their failure keeps them from another.
    await run("one", "one two", "One.");
    expect(asked.length).toBe(2);
    await run("one two three", "four");
    expect(asked.length).toBe(3);
    await endAndHear("four");
    expect(told()).toEqual([{ type: "heard", text: "four" }]);
  });

  it("sends only the words when the coach has failed by the end of the answer", async () => {
    coach = failing;
    await listen();
    await run(HELD);
    expect(asked.length).toBe(1);
    await endAndHear();
    expect(told()).toEqual([{ type: "heard", text: FINAL }]);
  });

  it("begins one below the level for nothing, and one for the same words only once", async () => {
    await listen();
    says(HELD, 0.4);
    await settle();
    expect(asked.length).toBe(0);
    await run(HELD, "jesus is not God,");
    says(HELD, 0.1);
    await run(HELD);
    expect(asked.length).toBe(1);
  });

  const none = async (session = "s1", hello: object = {}, site = SITE) => {
    await listen(session, hello, site);
    await run(HELD);
    await endAndHear();
    expect(asked.length).toBe(0);
    expect(told()).toEqual([{ type: "heard", text: FINAL }]);
  };

  it("begins none on the message that ends his turn", async () => {
    await listen();
    await endAndHear();
    expect(asked.length).toBe(0);
    expect(told()).toEqual([{ type: "heard", text: FINAL }]);
  });
  it("begins none for a second try", async () => {
    sessionWith({ mode: "practice", second: { quote: "q", answer: "a", line: "l", worked: "w", next_topic: "jesus-god", next_member: "Academic" } });
    await none();
  });
  it("begins none for the first words of a conversation", () => none(""));
  it("begins none for words that would start a new sitting", async () => {
    db.exec("DELETE FROM sittings");
    await none();
  });
  it("begins none for a page that doesn't say it can take one", () => none("s1", { ahead: undefined }));
  it("begins none on the local copy that the owner's plan answers", async () => {
    Object.assign(env, { COACH_ENGINE: "claude-code", COACH_BRIDGE_URL: "http://bridge.test" });
    await none("s1", {}, "http://127.0.0.1:8787");
  });
});

describe("C7: what a thrown-away reply cost has a role of its own", () => {
  const get = async (path: string, as: string) =>
    (await worker.fetch(new Request(SITE + path, { headers: { authorization: "Bearer " + as } }), env, ctx)).json() as Promise<any>;

  it("counts towards the day's and month's limits, and never towards his sitting or his turns in a minute", async () => {
    env.TURNS_PER_MINUTE = "1";
    coach = () => answered(REPLY, 100_000);
    await listen();
    says("one", 0.6);
    await coachAsked();
    await settle();
    says("one two", 0.1);
    await done();
    expect(usage().map((u) => u.role)).toEqual(["ahead"]);
    expect(rows("SELECT turns, cost_micros FROM sittings")).toEqual([{ turns: 1, cost_micros: 0 }]);
    const status = await get("/api/status", CODE);
    expect(status.spent_usd.you_today).toBe(0.2);
    expect(status.spent_usd.you_month).toBe(0.2);
    const res = await worker.fetch(new Request(SITE + "/api/turn", { method: "POST", headers: { authorization: "Bearer " + CODE }, body: JSON.stringify({ session_id: "s1", text: "Hello" }) }), env, ctx);
    expect(res.status).toBe(200);
    await res.text();
  });

  it("stands with its session in the owner's list, as the cost of the hearing does", async () => {
    coach = () => answered(REPLY, 100_000);
    await replied();
    page.close();
    await done();
    const listed = await get("/api/admin/sessions?user=u1", OWNER);
    expect(listed.sessions.find((s: any) => s.id === "s1").cost_usd).toBe(0.2);
  });

  it("is kept when he leaves in the middle of his answer", async () => {
    await listen();
    says(HELD, 0.6);
    await coachAsked();
    await settle();
    page.close();
    await done();
    expect(usage()).toEqual([{ role: "ahead", cost_micros: expect.any(Number) }]);
    expect(saved().lines.length).toBe(2);
  });

  it("keeps a reply thrown away while the coach still speaks, once he has done, and asks him nothing further", async () => {
    let answer: () => void = () => {};
    coach = () => new Promise<Response>((r) => (answer = () => r(calledTool())));
    await listen();
    says("one", 0.6);
    await coachAsked();
    says("one two", 0.1);
    answer();
    await done();
    expect(usage()).toEqual([{ role: "ahead", cost_micros: expect.any(Number) }]);
    expect(asked.length).toBe(1);
  });
});

describe("C8: with the level off, or never reached, all is as today", () => {
  // Today's messages for this answer, and for the turn the page then asks for.
  const TODAY = [{ type: "speech" }, { type: "heard", text: FINAL }];
  const TURN = `data: ${JSON.stringify({ say: REPLY })}\n\n`;
  const turnEvents = async () => {
    const res = await worker.fetch(new Request(SITE + "/api/turn", { method: "POST", headers: { authorization: "Bearer " + CODE }, body: JSON.stringify({ session_id: "s1", text: FINAL, tz: "UTC" }) }), env, ctx);
    const events = await res.text();
    await done();
    return events;
  };

  it.each([
    ["no setting", undefined, 0.7],
    ["off", "training=off practice=off", 0.7],
    ["off for training alone", "training=off practice=0.3", 0.7],
    ["a level that the hearing never reaches", "training=0.8 practice=0.8", 0.7],
  ])("sends today's messages and asks the coach once, with %s", async (_name, setting, sure) => {
    env.ASK_AHEAD = setting;
    await listen();
    says(HELD, sure);
    await settle();
    expect(asked.length).toBe(0);
    await endAndHear();
    expect(page.said()).toEqual(TODAY);
    expect(page.closed).toBe(true);
    const events = await turnEvents();
    expect(events.startsWith(TURN)).toBe(true);
    expect(events.match(/^data: /gm)!.length).toBe(2);
    expect(asked.length).toBe(1);
  });

  it("gives a turn the page asks for the same messages whatever the setting", async () => {
    const given = async (setting: string) => {
      env.ASK_AHEAD = setting;
      db.prepare("UPDATE sessions SET state = ?, updated_at = ? WHERE id = 's1'").run(state(), Date.now() - 60_000);
      db.exec("UPDATE sittings SET turns = 1");
      return turnEvents();
    };
    expect(await given(ON)).toBe(await given("training=off practice=off"));
  });

  it.each([["off", 0], ["0.5", 1]])("takes a practice's level from its own, here %s, whatever training's is", async (level, times) => {
    env.ASK_AHEAD = `training=0.5 practice=${level}`;
    addSession("practice-1", { mode: "practice", roundStart: 1 });
    addSitting("practice-1");
    db.exec("UPDATE sittings SET mode = 'practice' WHERE session_id = 'practice-1'");
    await listen("practice-1");
    says(HELD, 0.6);
    await settle();
    expect(asked.length).toBe(times);
  });

  it("ships with a level or off for each, and takes a level from 0.3 to 0.8 for each", () => {
    const vars = JSON.parse(readFileSync("wrangler.jsonc", "utf8")).vars;
    // A level is changed, or set back to off, in that one line, so it is not named here.
    expect(vars.ASK_AHEAD).toMatch(/^training=(off|0\.[3-8]) practice=(off|0\.[3-8])$/);
    expect(vars.ASK_AHEAD_NOTE).toContain("coach that the site uses now");
    expect([aheadLevel("training=0.3 practice=0.8", "training"), aheadLevel("training=0.3 practice=0.8", "practice")]).toEqual([0.3, 0.8]);
    for (const no of ["training=0.2", "training=0.9", "training=0", "training=1", "training=0.5x", ""]) expect(aheadLevel(no, "training")).toBeNull();
  });
});

describe("C9: with every delay the same, no answer begins later than with the setting off", () => {
  const TRIP = 80, COACH = 120, TIMES = 3;
  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const LONG = 3 * TRIP + COACH, MOMENT = 5;

  // The time from the end of his answer to the coach's first word on the page: from the held reply, or else from the
  // turn that the page asks for with the words it was sent.
  async function beginsAfter(setting: string, answer: () => Promise<void>, final: string) {
    env.ASK_AHEAD = setting;
    delete env.USER_DAILY_USD;
    db.prepare("UPDATE sessions SET state = ?, updated_at = ? WHERE id = 's1'").run(state(nowState), Date.now() - 60_000);
    db.exec("UPDATE sittings SET turns = 1, cost_micros = 0, closed_at = NULL; UPDATE cards SET body = 'THE CARD'");
    tripMs = TRIP;
    await listen();
    await answer();
    let first = 0;
    page.onsend = (d) => { if (!first && String(d).includes('"say"')) first = performance.now(); };
    const ended = performance.now();
    ends(final);
    await vi.waitFor(() => expect(told().length).toBeGreaterThan(0), { timeout: 3000, interval: 1 });
    if (told()[0]!.reply) await vi.waitFor(() => expect(first).toBeGreaterThan(0), { timeout: 3000, interval: 1 });
    else {
      const res = await worker.fetch(new Request(SITE + "/api/turn", { method: "POST", headers: { authorization: "Bearer " + CODE }, body: JSON.stringify({ session_id: "s1", text: final, tz: "UTC" }) }), env, ctx);
      if (res.body && res.headers.get("content-type")!.startsWith("text/event-stream")) {
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        for (let text = ""; !first; ) {
          const { value, done: over } = await reader.read();
          if (over) break;
          if ((text += value).includes('"say"')) first = performance.now();
        }
        while (!(await reader.read()).done);
      } else first = performance.now();
    }
    page.close();
    await done();
    tripMs = 0;
    return first - ended;
  }
  let nowState: object = {};
  const typical = async (setting: string, answer: () => Promise<void>, final: string) => {
    const times: number[] = [];
    for (let i = 0; i < TIMES; i++) times.push(await beginsAfter(setting, answer, final));
    return times.sort((a, b) => a - b)[1]!;
  };
  const stops = (wait: number) => async () => { says(HELD, 0.6); await pause(wait); };
  beforeEach(() => {
    nowState = {};
    coach = async () => (await pause(COACH), answered(REPLY));
  });

  const answers: [string, () => Promise<void>, string?, (() => void)?][] = [
    ["he stops, the level reached long before", stops(LONG)],
    ["he stops, the coach still to answer", stops(TRIP + 20)],
    ["he stops a moment after the level is reached", stops(MOMENT)],
    ["he pauses in the middle", async () => { says("Jesus is", 0.6); await pause(LONG); says(HELD, 0.2); await pause(20); says(HELD, 0.6); await pause(MOMENT); }],
    ["his last words change", async () => { await stops(LONG)(); says(HELD + " at all", 0.2); }, HELD + " at all."],
    ["the level is never reached", async () => { says(HELD, 0.4); await pause(LONG); }],
    ["it is his second try", stops(LONG), FINAL, () => (nowState = { mode: "practice", second: { quote: "q", answer: "a", line: "l", worked: "w", next_topic: "jesus-god", next_member: "Academic" } })],
    ["a limit refuses him", async () => { env.USER_DAILY_USD = "0"; await stops(LONG)(); }],
  ];
  it.each(answers)("begins no later when %s", async (_name, answer, final = FINAL, set) => {
    set?.();
    const off = await typical("training=off practice=off", answer, final);
    const on = await typical(ON, answer, final);
    expect(on).toBeLessThan(off + TRIP);
  }, 30_000);

  it("begins later by no more than that one trip when the last check finds a change", async () => {
    const change = async () => { await stops(LONG)(); db.exec("UPDATE cards SET body = 'ANOTHER CARD'"); };
    const off = await typical("training=off practice=off", change, FINAL);
    const on = await typical(ON, change, FINAL);
    expect(on).toBeGreaterThan(off);
    expect(on).toBeLessThan(off + 2 * TRIP);
  }, 30_000);
});

describe("C4, C5: the coaching of a practice is made ready after a held reply is saved, and never after one thrown away", () => {
  async function leaveTaken() {
    const turn = [{ speaker: "trainee", text: "Tell me more." }, { speaker: "coach", text: "<member>Hello.</member>" }];
    addSession("practice-1", { mode: "practice", roundStart: 1, lines: [...turn, ...turn, ...turn] });
    addSitting("practice-1");
    db.exec("UPDATE sittings SET mode = 'practice' WHERE session_id = 'practice-1'");
    coach = () => answered("<member>I have to go now. Goodbye.</member>");
    await listen("practice-1");
    says(HELD, 0.6);
    await coachAsked();
    await settle();
    await endAndHear();
  }
  const practice = () => JSON.parse(rows("SELECT state FROM sessions WHERE id = 'practice-1'")[0]!.state);

  it("is made ready once the page has taken the reply", async () => {
    await leaveTaken();
    expect(asked.length).toBe(1);
    took();
    await done();
    expect(practice().preparations).toBe(1);
    expect(asked.length).toBeGreaterThan(1);
  });

  it("is not made ready for a reply thrown away", async () => {
    await leaveTaken();
    page.close();
    await done();
    expect(practice().preparations).toBeUndefined();
    expect(asked.length).toBe(1);
  });
});

describe("C4: the held reply comes in the same form as a turn's", () => {
  it("says first that the training has gone on in a newer session, as a turn does", async () => {
    addSession("s2", { first: "s1" }, Date.now() - 30_000);
    addSitting("s2");
    await replied();
    expect(told()).toEqual([{ type: "heard", text: FINAL, reply: true }, { moved: true }, { say: REPLY }]);
  });
});

describe("C4: at the end of his answer, by the hearing or by Mute", () => {
  it("sends the held reply when he ends his answer with Mute, and the hearing has no more sound by then", async () => {
    await listen();
    says(HELD, 0.6);
    await coachAsked();
    page.fire("message", JSON.stringify({ type: "finish" }));
    await vi.waitFor(() => expect(told().length).toBe(2), { timeout: 4000, interval: 10 });
    expect(told()).toEqual([{ type: "heard", text: HELD, reply: true }, { say: REPLY }]);
    const sent = model.sent.length;
    page.fire("message", new ArrayBuffer(2560));
    expect(model.sent.length).toBe(sent);
    expect(model.closed).toBe(true);
  });

  it("counts how long ago his last word ended at the moment of sending", async () => {
    await listen();
    says(HELD, 0.6);
    await coachAsked();
    await settle();
    tripMs = 200;
    model.fire("message", JSON.stringify({ event: "EndOfTurn", transcript: FINAL, end_of_turn_confidence: 0.95, audio_window_end: 2, words: [{ end: 1.5 }] }));
    await vi.waitFor(() => expect(told().length).toBeGreaterThan(0), { timeout: 3000, interval: 10 });
    expect(told()[0]!.ended_ms_ago).toBeGreaterThanOrEqual(690);
  });
});

// A practice at its last words: the member's line that a row of the bank answers, and the two calls that end it.
const MOMENT = "Your Bible has later additions, like Mark 16:9\u201320 and John 7:53\u20138:11.";
const use = (name: string, input: object) => ({ type: "tool_use", id: name, name, input });
const HIS = use("answer_last_words", { reply: "I would need to think about that." });
const CLAIM = use("check_point", {
  claim: MOMENT, row: 4, row_says: MOMENT, next_words: "", moved: "", moved_then: "", try_saying: "Ask him what he means.",
  answer: "We know they're additions because the manuscripts survive. Neither touches the cross or the Son.",
});
const calls = (...blocks: ReturnType<typeof use>[]) => {
  const events: [string, object][] = [
    ["message_start", { message: { id: "m", type: "message", role: "assistant", model: "claude-sonnet-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100_000, output_tokens: 1 } } }],
    ...blocks.flatMap((b, index): [string, object][] => [
      ["content_block_start", { index, content_block: { ...b, input: {} } }],
      ["content_block_delta", { index, delta: { type: "input_json_delta", partial_json: JSON.stringify(b.input) } }],
      ["content_block_stop", { index }],
    ]),
    ["message_delta", { delta: { stop_reason: "tool_use", stop_sequence: null }, usage: { output_tokens: 5 } }],
    ["message_stop", {}],
  ];
  return new Response(events.map(([type, body]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...body })}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
};
// A check of the ending's is asked without a stream and with no tools.
const checked = () => Response.json({ id: "c", type: "message", role: "assistant", model: "claude-sonnet-5-5", content: [{ type: "text", text: "-" }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 100_000, output_tokens: 5 } });
const isCheck = (n: number) => !(asked[n] as { tools?: unknown }).tools;

async function practiceHeld(more: object = {}) {
  const turn = [{ speaker: "trainee", text: "Tell me more." }, { speaker: "coach", text: `<member>${MOMENT}</member>` }];
  addSession("practice-1", { mode: "practice", roundStart: 1, lines: [...turn, ...turn, ...turn], ...more });
  addSitting("practice-1");
  db.exec("UPDATE sittings SET mode = 'practice' WHERE session_id = 'practice-1'");
  await listen("practice-1");
  says(HELD, 0.6);
}
const practiceRow = () => rows("SELECT state, cost_micros FROM sessions WHERE id = 'practice-1'")[0]!;

describe("C7: a thrown-away practice reply", () => {
  it("counts a check that comes back late towards neither his session nor his sitting", async () => {
    const held: (() => void)[] = [];
    let turns = 0;
    coach = () => {
      const n = asked.length - 1;
      if (isCheck(n)) {
        // Whether the answer fits is said at once; the search for it in her lines is not back until later.
        if (String((asked[n]!.messages[0] as { content: string }).content).startsWith("The answer:"))
          return new Promise<Response>((r) => held.push(() => r(checked())));
        return checked();
      }
      return [calls(HIS), calls(CLAIM)][turns++] ?? failing();
    };
    await practiceHeld();
    await settle();
    expect(held.length).toBeGreaterThan(0);
    says(HELD + " at all", 0.1);
    await settle();
    const before = usage().length;
    held.forEach((answer) => answer());
    await done();
    expect(usage().length).toBeGreaterThan(before);
    expect([...new Set(usage().map((u) => u.role))]).toEqual(["ahead"]);
    expect(practiceRow().cost_micros).toBe(0);
    expect(rows("SELECT cost_micros FROM sittings WHERE session_id = 'practice-1'")).toEqual([{ cost_micros: 0 }]);
  });

  it("asks none of the ending's checks once it has been thrown away", async () => {
    let answer: () => void = () => {};
    coach = () => asked.length === 1 ? calls(HIS)
      : asked.length === 2 ? new Promise<Response>((r) => (answer = () => r(calls(CLAIM))))
      : checked();
    await practiceHeld();
    await coachAsked(2);
    says(HELD + " at all", 0.1);
    answer();
    await done();
    expect(asked.length).toBe(2);
  });
});

describe("C4, C5: the coaching made ready, and a held reply", () => {
  const made = { preparing: 5, prepared: JSON.stringify({ claim: null, end: { worked: "PREPARED WORKED", next_topic: "jesus-god", next_member: "Academic" }, found: null }) };
  const marks = () => { const s = JSON.parse(practiceRow().state); return [s.preparing, s.prepared]; };
  async function heldWithCoaching() {
    coach = () => calls(HIS);
    await practiceHeld(made);
    await coachAsked();
    await settle();
    await endAndHear();
  }

  it("uses the coaching made ready as a turn does, and keeps it in the saved session until it is saved", async () => {
    await heldWithCoaching();
    expect(told().map((m) => m.say ?? "").join("")).toContain("PREPARED WORKED");
    expect(asked.length).toBe(1);
    expect(marks()).toEqual([made.preparing, made.prepared]);
    took();
    await done();
    expect(marks()).toEqual([undefined, undefined]);
  });

  it("leaves the mark and the coaching in the saved session when it is thrown away", async () => {
    await heldWithCoaching();
    page.close();
    await done();
    expect(marks()).toEqual([made.preparing, made.prepared]);
  });
});
