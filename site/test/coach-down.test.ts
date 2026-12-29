import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Window } from "happy-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { whyDown } from "../src/coach-down";
import worker from "../src/index";
import type { Env } from "../src/index";
import { practiceStart } from "../src/practice";
import { json, openPage, type OpenedPage } from "./page-harness";

// Dec 23, 2026: on the live site a practice stopped with "The coach could not answer 400", said in the coach's voice,
// and then "Your turn: speak now". The owner: it is "supposed to just go as a label rather than the coach actually
// telling me that".

const OWNER = "o".repeat(40);
const TITLE = "The coach can't answer right now";
const refusal = (type: string, message: string, details?: object) => ({ type: "error", error: { type, message, ...(details ? { details } : {}) } });
// Anthropic's own words for an account with no credit, as the test key got them on Dec 21, 2026.
const NO_CREDIT = refusal("invalid_request_error", "Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.");

const answered = (text: string) => {
  const events: [string, object][] = [
    ["message_start", { message: { id: "m", type: "message", role: "assistant", model: "claude-sonnet-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 1 } } }],
    ["content_block_start", { index: 0, content_block: { type: "text", text: "" } }],
    ["content_block_delta", { index: 0, delta: { type: "text_delta", text } }],
    ["content_block_stop", { index: 0 }],
    ["message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 5 } }],
    ["message_stop", {}],
  ];
  return new Response(events.map(([type, body]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...body })}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
};

let anthropic: () => Response;
let sent: { tools: { name: string; strict?: boolean }[]; model: string; max_tokens: number; system: { text: string; cache_control?: object }[] }[] = [];
let env: Env;
let version = "v1";

beforeEach(() => {
  sent = [];
  version = "v1";
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync("schema.sql", "utf8"));
  const statement = (sql: string, args: unknown[] = []): unknown => ({
    bind: (...given: unknown[]) => statement(sql, given),
    first: async () => db.prepare(sql).get(...(args as never[])) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...(args as never[])) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...(args as never[])).changes) } }),
  });
  env = {
    DB: { prepare: (sql: string) => statement(sql), batch: async (all: { run(): Promise<unknown> }[]) => { for (const s of all) await s.run(); return []; } },
    OWNER_TOKEN: OWNER, ANTHROPIC_API_KEY: "a-key", TURNS_PER_MINUTE: "999", HEARING: "whisper",
    get VERSION() { return { id: version }; },
  } as unknown as Env;
  vi.stubGlobal("fetch", async (_url: unknown, init: { body: string }) => { sent.push(JSON.parse(init.body)); return anthropic(); });
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

const refuse = (status: number, body: object) => () =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "x-should-retry": "false" } });

const call = (path: string, body?: object, signedIn = true) =>
  worker.fetch(
    new Request("https://site.test" + path, {
      method: body ? "POST" : "GET",
      headers: { ...(signedIn ? { authorization: "Bearer " + OWNER } : {}), "content-type": "application/json" },
      body: body && JSON.stringify(body),
    }),
    env,
    { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext,
  );
const practise = async () => {
  const text = await (await call("/api/turn", { group: "islam", practice: { topic: "any" } })).text();
  return JSON.parse(text.trim().split("\n\n").at(-1)!.slice(6)).end;
};
const trouble = async () => ((await (await call("/api/status")).json()) as { coach_trouble: { why: string; said: string } | null }).coach_trouble;
const check = async () => (await call("/api/coach-check", {}, false)).json();

describe("when Anthropic refuses the coach", () => {
  it("tells the page a reason, and no code or word of Anthropic's", async () => {
    anthropic = refuse(400, NO_CREDIT);
    const end = await practise();
    expect(end).toMatchObject({ status: 503, reason: "coach-down" });
    expect(end.error).not.toMatch(/\d|credit|Anthropic/);
  });

  it("tells the owner the real reason, until the coach answers someone again", async () => {
    vi.useFakeTimers({ now: 1_000_000, toFake: ["Date"] });
    expect(await trouble()).toBeNull();
    anthropic = refuse(400, NO_CREDIT);
    await practise();
    expect(await trouble()).toMatchObject({ why: "credit", said: NO_CREDIT.error.message });
    vi.setSystemTime(2_000_000);
    anthropic = () => answered("You're at a stall. Here's Yusuf. <member>Peace.</member>");
    expect((await practise()).status).toBe(200);
    expect(await trouble()).toBeNull();
  });

  it("tells no trainee the reason", async () => {
    anthropic = refuse(400, NO_CREDIT);
    await practise();
    const { hashCode } = await import("../src/auth");
    await env.DB.prepare("INSERT INTO users (id, name, code_hash, active, created_at) VALUES ('u1', 'Ann', ?, 1, 0)").bind(await hashCode("ANN-CODE")).run();
    const res = await worker.fetch(new Request("https://site.test/api/status", { headers: { authorization: "Bearer ANN-CODE" } }), env, {} as ExecutionContext);
    expect(res.status).toBe(200);
    expect(await res.json()).not.toHaveProperty("coach_trouble");
  });

  it("calls a busy service busy, and does not trouble the owner with it", async () => {
    anthropic = refuse(529, refusal("overloaded_error", "Overloaded"));
    expect(await practise()).toMatchObject({ status: 503, reason: "busy" });
    expect(await trouble()).toBeNull();
  });

  it.each([
    [400, refusal("invalid_request_error", "You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC."), "limit"],
    [429, refusal("rate_limit_error", "You have reached your API usage limits", { error_code: "enforced_spend_limit_reached" }), "limit"],
    [402, refusal("billing_error", "There's an issue with your billing"), "credit"],
    [401, refusal("authentication_error", "invalid x-api-key"), "key"],
    [400, refusal("invalid_request_error", "messages: text content blocks must be non-empty"), "request"],
    [500, refusal("api_error", "Internal server error"), "busy"],
    [429, refusal("rate_limit_error", "Too many requests"), "busy"],
  ])("a %i of that kind is told apart", async (status, body, why) => {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    anthropic = refuse(status, body);
    const error = await new Anthropic({ apiKey: "k", maxRetries: 0 }).messages.create({ model: "m", max_tokens: 1, messages: [] }).catch((e: unknown) => e);
    expect(whyDown(error)).toBe(why);
  });

  it("calls a fault of the site's own the site's", () => expect(whyDown(new Error("D1_ERROR"))).toBe("site"));
});

describe("the page, when the coach can't answer", () => {
  let page: OpenedPage;
  afterEach(() => page?.close());

  async function start(width: number, turn: () => Response) {
    const heard: string[] = [];
    page = await openPage(
      (r) => (r.path === "/api/cards" ? json({ groups: { islam: { fields: null, saved_at: 1, last_turn_at: 1 } } })
        : r.path === "/api/turn" ? turn()
        : json(r.path === "/api/status" ? { practice_topics: { islam: [{ id: "paul", name: "Paul" }] } } : {})),
      { hash: "#home", width, stored: { "invite-code": "invited", "home-side": "practice" } },
    );
    const w = page.window as unknown as Record<string, any>;
    w.TextDecoderStream = TextDecoderStream;
    w.speechSynthesis = { ...w.speechSynthesis, speak(u: { text: string; onstart?(): void; onend?(): void }) {
      if (u.text.trim()) heard.push(u.text);
      setTimeout(() => { u.onstart?.(); u.onend?.(); }, 0);
    } };
    const b = page.document.createElement("button");
    b.id = "try-practice";
    Object.assign(b.dataset, { act: "practice", group: "islam", topic: "any" });
    page.document.body.appendChild(b);
    page.click("#try-practice");
    for (let i = 0; i < 5; i++) await page.settle();
    return heard;
  }
  const hidden = (selector: string) => (page.document.querySelector(selector) as unknown as { hidden: boolean }).hidden;
  const text = (selector: string) => page.document.querySelector(selector)!.textContent!;
  const ending = (end: object) => () => new Response(`data: ${JSON.stringify({ end })}\n\n`, { headers: { "content-type": "text/event-stream" } });

  for (const [screen, width] of [["a phone", 390], ["a desktop", 1280]] as const) {
    it(`says nothing aloud on ${screen}, stops, and shows the notice on home`, async () => {
      const heard = await start(width, ending({ status: 503, error: "x", reason: "coach-down" }));
      expect(heard).toEqual([]);
      expect(hidden("#live")).toBe(true);
      expect(hidden("#why")).toBe(false);
      expect(text("#why-title")).toBe(TITLE);
      expect(text("#why-text")).toMatch(/^Sorry.*try again later\.$/);
      await new Promise((r) => setTimeout(r, 60));
      expect(text("#announce")).toBe(TITLE);
    });
  }

  it("does the same when the coach is busy", async () => {
    expect(await start(390, ending({ status: 503, error: "x", reason: "busy" }))).toEqual([]);
    expect(text("#why-title")).toBe("The coach is busy");
  });

  it("does the same for a failure that gives no reason", async () => {
    expect(await start(390, () => new Response("<h1>Error 1101</h1>", { status: 500 }))).toEqual([]);
    expect(text("#why-title")).toBe(TITLE);
  });

  it("still says aloud that an allowance is used up", async () => {
    const heard = await start(390, () => json({ error: "You've used today's training allowance.", reason: "user-day" }, 429));
    expect(heard.join(" ")).toContain("allowance");
  });
});

describe("the owner's page", () => {
  async function open(coach_trouble: object | null) {
    const window = new Window({ url: "https://bootcamp.test/admin", settings: { enableJavaScriptEvaluation: true, suppressInsecureJavaScriptEnvironmentWarning: true, disableJavaScriptFileLoading: true, handleDisabledFileLoadingAsSuccess: true } });
    window.sessionStorage.setItem("owner-token", OWNER);
    const usd = { site_month: 1, site_today: 1, you_month: 1, you_today: 1 };
    (window as unknown as Record<string, unknown>).fetch = async (path: string) =>
      json(path === "/api/status" ? { spent_usd: usd, limits_usd: usd, paused: false, coach_trouble } : path === "/api/admin/users" ? { users: [] } : { signins: [] });
    window.document.write(readFileSync("public/admin.html", "utf8"));
    await new Promise((r) => setTimeout(r, 20));
    const box = window.document.querySelector("#trouble") as unknown as { hidden: boolean; textContent: string };
    const got = { hidden: box.hidden, text: box.textContent };
    await window.happyDOM.close();
    return got;
  }

  it("says the real reason, and what to do", async () => {
    const got = await open({ why: "credit", said: NO_CREDIT.error.message, at: 1 });
    expect(got.hidden).toBe(false);
    expect(got.text).toMatch(/out of credit\. Add credit under Billing/);
    expect(got.text).toContain("Your credit balance is too low");
  });

  it("shows nothing when nothing is wrong", async () => expect((await open(null)).hidden).toBe(true));
});

describe("the release's check of the live coach", () => {
  it("needs no sign-in, and sends the coach's own model and tools for training and practice, without the materials", async () => {
    anthropic = () => answered("ready");
    expect(await check()).toEqual({ ok: true });
    const { coachRequest } = await import("../src/anthropic");
    expect(sent.map((s) => s.tools)).toEqual((["training", "practice"] as const).map((m) => JSON.parse(JSON.stringify(coachRequest("islam", m).tools))));
    expect(new Set(sent.map((s) => s.model))).toEqual(new Set([coachRequest("islam").model]));
    expect(JSON.stringify(sent.map((s) => s.system)).length).toBeLessThan(1500);
    // As many cached blocks as the site sends at the most, since the API refuses a request with too many.
    const start = practiceStart("islam", {}, () => 0);
    if ("error" in start) throw new Error(start.error);
    const fullest = [coachRequest("islam"), coachRequest("islam", "practice", "coach", undefined, start.topic.more)];
    expect(sent.map((s) => s.system.map((b) => b.cache_control))).toEqual(fullest.map((r) => r.system.map((b) => b.cache_control)));
    expect(sent[1].system).toHaveLength(4);
    expect(sent[1].system.filter((b) => b.cache_control)).toHaveLength(3);
    expect(sent.every((s) => s.max_tokens <= 64)).toBe(true);
  });

  it("can't be made to spend: once it is answered, that holds until the next deploy", async () => {
    anthropic = () => answered("ready");
    await Promise.all([check(), check(), check()]);
    for (let i = 0; i < 5; i++) expect(await check()).toEqual({ ok: true });
    expect(sent).toHaveLength(2);
    version = "v2";
    expect(await check()).toEqual({ ok: true });
    expect(sent).toHaveLength(4);
  });

  it("says why it failed in one word, tells the owner's page, and asks again only after a while", async () => {
    vi.useFakeTimers({ now: 1_000_000, toFake: ["Date"] });
    anthropic = refuse(400, NO_CREDIT);
    expect(await check()).toEqual({ ok: false, why: "credit" });
    expect(await check()).toEqual({ ok: false, why: "credit" });
    expect(sent).toHaveLength(1);
    expect(await trouble()).toMatchObject({ why: "credit" });
    vi.setSystemTime(1_016_000);
    anthropic = () => answered("ready");
    expect(await check()).toEqual({ ok: true });
    expect(await trouble()).toBeNull();
  });
});

describe("the tools of a practice, as the API is sent them", () => {
  it("use no keyword strict mode refuses", async () => {
    const { practiceTools } = await import("../src/anthropic");
    const { GROUP_IDS } = await import("../src/card");
    const allowed = new Set(["type", "properties", "required", "additionalProperties", "enum", "description"]);
    const walk = (schema: Record<string, unknown>) => {
      for (const k of Object.keys(schema)) expect(allowed).toContain(k);
      if (schema.type === "object") expect(schema.additionalProperties).toBe(false);
      for (const p of Object.values((schema.properties ?? {}) as Record<string, Record<string, unknown>>)) walk(p);
    };
    for (const g of GROUP_IDS) for (const t of practiceTools(g)) walk(t.input_schema as Record<string, unknown>);
  });
});
