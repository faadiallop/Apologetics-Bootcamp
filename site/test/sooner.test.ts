import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashCode } from "../src/auth";
import worker from "../src/index";
import type { Env } from "../src/index";

// How much sooner the coach could be started, and how often the trainee then went on (blueprint #553, D6).

const OWNER = "o".repeat(40);
const CODE = "TRAINEE-CODE-0001";

class FakeSocket {
  binaryType = "blob";
  sent: unknown[] = [];
  private closed = false;
  private handlers: Record<string, ((e: { data?: unknown }) => void)[]> = {};
  accept() {}
  send(data: unknown) { if (this.closed) throw new Error("closed"); this.sent.push(data); }
  close() { if (this.closed) return; this.closed = true; this.fire("close"); }
  addEventListener(type: string, handler: (e: { data?: unknown }) => void) { (this.handlers[type] ??= []).push(handler); }
  fire(type: string, data?: unknown) { for (const h of this.handlers[type] ?? []) h({ data }); }
  said() { return this.sent.filter((d): d is string => typeof d === "string").map((d) => JSON.parse(d) as Record<string, unknown>); }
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

let db: DatabaseSync;
let env: Env;
let version = "v1";
// What the database does with a statement on the answers kept: nothing, a fault, or nothing until it lets go.
let fault: "none" | "fails" | "slow" = "none";
let release: () => void = () => {};
let errors: string[] = [];
let page: FakeSocket;
let model: FakeSocket;
const waiting: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => waiting.push(p), passThroughOnException() {} } as unknown as ExecutionContext;
const done = () => Promise.all(waiting.splice(0));

beforeEach(async () => {
  db = new DatabaseSync(":memory:");
  db.exec(readFileSync("schema.sql", "utf8"));
  db.prepare("INSERT INTO users (id, name, code_hash, active, created_at) VALUES ('u1', 'Ann', ?, 1, 0)").run(await hashCode(CODE));
  const let_go = new Promise<void>((resolve) => (release = resolve));
  const gate = async (sql: string) => {
    if (!/\bearly_starts\b/.test(sql)) return;
    if (fault === "fails") throw new Error("no room for it");
    if (fault === "slow") await let_go;
  };
  type Statement = { bind(...a: unknown[]): Statement; first(): Promise<unknown>; all(): Promise<unknown>; run(): Promise<unknown> };
  const statement = (sql: string, args: unknown[] = []): Statement => ({
    bind: (...given) => statement(sql, given),
    first: async () => (await gate(sql), db.prepare(sql).get(...(args as never[])) ?? null),
    all: async () => (await gate(sql), { results: db.prepare(sql).all(...(args as never[])) }),
    run: async () => (await gate(sql), { meta: { changes: Number(db.prepare(sql).run(...(args as never[])).changes) } }),
  });
  env = {
    DB: { prepare: (sql: string) => statement(sql), batch: async (all: Statement[]) => { for (const s of all) await s.run(); return []; } },
    OWNER_TOKEN: OWNER, ANTHROPIC_API_KEY: "a-key", HEARING: "flux",
    AI: { run: async () => ({ webSocket: model }) },
    get VERSION() { return { id: version }; },
  } as unknown as Env;
  version = "v1";
  fault = "none";
  errors = [];
  vi.stubGlobal("Response", WorkersResponse);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation((line: string) => void errors.push(line));
});
afterEach(async () => {
  release();
  await done();
  vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks();
});

// The page opens the site's hearing socket and says who it is; the site opens the stand-in for the hearing model.
async function listening(as = CODE, session_id = "") {
  model = new FakeSocket();
  vi.stubGlobal("WebSocketPair", class { 0 = new FakeSocket(); 1 = new FakeSocket(); constructor() { page = this[1]; } });
  await worker.fetch(new Request("https://site.test/api/listen-stream", { headers: { upgrade: "websocket" } }), env, ctx);
  page.fire("message", JSON.stringify({ token: as, session_id }));
  page.fire("message", new ArrayBuffer(2560));
  for (let i = 0; i < 100 && !model.sent.length; i++) await (vi.isFakeTimers() ? vi.advanceTimersByTimeAsync(1) : new Promise((r) => setTimeout(r, 1)));
  expect(model.sent.length).toBe(1);
}

// What the model says: its words, how sure it is that he has finished, and the seconds of sound it has heard.
type Said = [words: string, sure: number | undefined, at: number];
const says = ([transcript, end_of_turn_confidence, audio_window_end]: Said, event = "Update") =>
  model.fire("message", JSON.stringify({ event, transcript, end_of_turn_confidence, audio_window_end }));
const ends = (said: Said) => says(said, "EndOfTurn");
async function answer(all: Said[], as = CODE) {
  await listening(as);
  says(["", 0.01, 0], "StartOfTurn");
  for (const said of all.slice(0, -1)) says(said);
  ends(all.at(-1)!);
  await done();
}

const LEVELS = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8];
const rows = () => {
  try {
    return db.prepare("SELECT * FROM early_starts ORDER BY id").all() as { id: number; version: string; levels: string }[];
  } catch {
    return [];
  }
};
/** For each level in turn: the milliseconds a start there would have saved, and the starts wasted. */
const kept = () => rows().map((r) => JSON.parse(r.levels) as [number, number][]);
const all = (saved: number, wasted: number) => LEVELS.map(() => [saved, wasted]);

describe("C23: for each answer the hearing ends by itself, how much sooner each level would have started the coach", () => {
  it("counts from the first message at the level on all his words to the end, by the model's seconds of sound", async () => {
    await answer([["how", 0.1, 1], ["how do you know", 0.35, 2], ["how do you know", 0.55, 2.25], ["how do you know", 0.75, 2.5], ["how do you know", 0.92, 3.5]]);
    expect(kept()).toEqual([[[1500, 0], [1250, 0], [1250, 0], [1000, 0], [1000, 0], [0, 0]]]);
  });

  it("takes a level as reached by a sureness equal to it", async () => {
    await answer([["yes", 0.3, 1], ["yes", 0.4, 2], ["yes", 0.5, 3], ["yes", 0.6, 4], ["yes", 0.7, 5], ["yes", 0.8, 6], ["yes", 0.9, 7]]);
    expect(kept()).toEqual([[[6000, 0], [5000, 0], [4000, 0], [3000, 0], [2000, 0], [1000, 0]]]);
  });

  it("wastes a start whose words then change, even if they change back", async () => {
    await answer([["yes", 0.85, 1], ["yes but", 0.1, 1.5], ["yes", 0.1, 2], ["yes", 0.95, 3]]);
    expect(kept()).toEqual([all(0, 1)]);
  });

  it("starts again on the new words", async () => {
    await answer([["yes", 0.85, 1], ["yes but no", 0.85, 2], ["yes but no", 0.95, 2.75]]);
    expect(kept()).toEqual([all(750, 1)]);
  });

  it("wastes the start where the model ends the answer with other words", async () => {
    await answer([["yes", 0.85, 1], ["yes indeed", 0.95, 2]]);
    expect(kept()).toEqual([all(0, 1)]);
  });

  it("holds words that differ in capitals or punctuation as the same, and a fall in sureness wastes nothing", async () => {
    await answer([["gods word", 0.85, 1], ["God's word.", 0.2, 2], ["God's word?", 0.95, 4]]);
    expect(kept()).toEqual([all(3000, 0)]);
  });

  it("starts at most three times in one answer", async () => {
    await answer([["a", 0.85, 1], ["a b", 0.85, 2], ["a b c", 0.85, 3], ["a b c d", 0.85, 4], ["a b c d", 0.95, 5]]);
    expect(kept()).toEqual([all(0, 3)]);
  });

  it("saves nothing where no start was made, and starts on no empty words", async () => {
    await answer([["", 0.85, 1], ["no", 0.1, 2], ["no", 0.95, 3]]);
    expect(kept()).toEqual([[[0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]]]);
  });

  it("follows on through a turn with no words in it", async () => {
    await listening();
    ends(["", 0.9, 1]);
    says(["no", 0.85, 2], "StartOfTurn");
    ends(["no", 0.95, 3]);
    await done();
    expect(kept()).toEqual([all(1000, 0)]);
  });

  it("keeps a row with the version and the figures alone, the owner's answers and a practice's too", async () => {
    await answer([["my own words", 0.85, 1], ["my own words", 0.95, 2]]);
    version = "v2";
    await answer([["mine", 0.95, 2]], OWNER);
    await listening(OWNER, "practice-1");
    ends(["yes", 0.95, 2]);
    await done();
    expect(rows().map((r) => Object.keys(r))).toEqual(Array(3).fill(["id", "version", "levels"]));
    expect(rows().map((r) => r.version)).toEqual(["v1", "v2", "v2"]);
    expect(JSON.stringify(rows())).not.toMatch(/words|u1|Ann|owner|practice/);
  });

  const sure: Said = ["yes", 0.85, 1];
  // Each of these follows an answer that is kept, so that keeping nothing at all would not pass.
  const kept_one = () => answer([["yes", 0.95, 2]]);

  it("leaves out an answer he ends with Mute", async () => {
    await kept_one();
    await listening();
    says(sure, "StartOfTurn");
    page.fire("message", JSON.stringify({ type: "finish" }));
    ends(["yes", 0.95, 3]);
    await done();
    expect(page.said().at(-1)).toEqual({ type: "heard", text: "yes" });
    expect(kept()).toHaveLength(1);
  });

  it("leaves out an answer the three-minute limit cuts off", async () => {
    await kept_one();
    vi.useFakeTimers();
    await listening();
    says(sure, "StartOfTurn");
    await vi.advanceTimersByTimeAsync(4 * 60_000);
    await done();
    expect(page.said().at(-1)).toEqual({ type: "quiet" });
    expect(kept()).toHaveLength(1);
  });

  it("leaves out an answer whose connection was lost, on either side", async () => {
    await kept_one();
    await listening();
    says(sure, "StartOfTurn");
    model.close();
    await done();
    await listening();
    says(sure, "StartOfTurn");
    page.close();
    await done();
    expect(kept()).toHaveLength(1);
  });

  it("keeps nothing from a model that never says how sure it is", async () => {
    await kept_one();
    await listening();
    says(["yes", undefined, 1], "StartOfTurn");
    ends(["yes", undefined, 2]);
    await done();
    expect(kept()).toHaveLength(1);
  });

  it("keeps none once a version has a thousand", async () => {
    await answer([["yes", 0.95, 2]]);
    const insert = db.prepare("INSERT INTO early_starts (version, levels) VALUES ('v1', '[]')");
    for (let i = 0; i < 998; i++) insert.run();
    await answer([["yes", 0.95, 2]]);
    await answer([["yes", 0.95, 2]]);
    expect(rows()).toHaveLength(1000);
    version = "v2";
    await answer([["yes", 0.95, 2]]);
    expect(rows()).toHaveLength(1001);
  });

  it("changes nothing for him if it cannot be kept, and only logs it", async () => {
    fault = "fails";
    await answer([["yes", 0.95, 2]]);
    expect(page.said()).toEqual([{ type: "speech" }, { type: "heard", text: "yes" }]);
    expect(db.prepare("SELECT role FROM usage").all()).toEqual([{ role: "listen" }]);
    expect(errors.map((l) => JSON.parse(l).event)).toEqual(["early start not kept"]);
  });

  it("has nothing wait for it: his words and the count of the hearing do not", async () => {
    fault = "slow";
    await listening();
    ends(["yes", 0.95, 2]);
    await vi.waitFor(() => expect(db.prepare("SELECT role FROM usage").all()).toHaveLength(1));
    expect(page.said().at(-1)).toEqual({ type: "heard", text: "yes" });
    expect(kept()).toEqual([]);
    release();
    await done();
    expect(kept()).toHaveLength(1);
  });

  it("leaves schema.sql as it is, so that a release deploys by itself", () => {
    expect(readFileSync("schema.sql", "utf8")).not.toMatch(/early_starts/);
  });
});
