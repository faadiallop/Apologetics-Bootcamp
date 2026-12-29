import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { vi } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/index";

// The site's turn endpoint with a stand-in coach, for the live site and for the local copy (blueprint #391, T1).

const OWNER = "o".repeat(40);
export const LIVE = "https://site.test";
export const LOCAL = "http://127.0.0.1:8787";

/** What the coach was asked: a request to Anthropic, or to the local bridge. */
export type Asked = { model: string; effort?: string; thinking?: unknown; output_config?: { effort: string }; max_tokens?: number; session?: string };
/** What the stand-in coach says: pieces, each at its own time after the turn begins. */
export type Said = [atMs: number, text: string][];

export function site(more: Record<string, unknown> = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync("schema.sql", "utf8"));
  const statement = (sql: string, args: unknown[] = []): unknown => ({
    bind: (...given: unknown[]) => statement(sql, given),
    first: async () => db.prepare(sql).get(...(args as never[])) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...(args as never[])) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...(args as never[])).changes) } }),
  });
  return {
    DB: { prepare: (sql: string) => statement(sql), batch: async (all: { all(): Promise<unknown>; run(): Promise<unknown> }[]) => {
      const results = [];
      for (const s of all) results.push(await s.all());
      return results;
    } },
    OWNER_TOKEN: OWNER, ANTHROPIC_API_KEY: "a-key", TURNS_PER_MINUTE: "999", HEARING: "whisper", ...more,
  } as unknown as Env;
}

const usage = { input_tokens: 1_000_000, output_tokens: 1_000_000 };

function live(model: string, words: Said, began: number) {
  const events: [string, object, number?][] = [
    ["message_start", { message: { id: "m", type: "message", role: "assistant", model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: usage.input_tokens, output_tokens: 1 } } }],
    ["content_block_start", { index: 0, content_block: { type: "text", text: "" } }],
    ...words.map(([at, text]): [string, object, number] => ["content_block_delta", { index: 0, delta: { type: "text_delta", text } }, at]),
    ["content_block_stop", { index: 0 }],
    ["message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: usage.output_tokens } }],
    ["message_stop", {}],
  ];
  return stream(events.map(([type, body, at]) => [`event: ${type}\ndata: ${JSON.stringify({ type, ...body })}\n\n`, at]), began, "text/event-stream");
}

/** The bridge's own lines: before the words, what it is given to send first, such as that Claude Code is ready. */
function local(model: string, words: Said, began: number, bridge: Bridge) {
  const done = { done: { model: bridge.answered ?? model, usage, stop_reason: "end_turn", content: [{ type: "text", text: words.map(([, t]) => t).join("") }], ...(bridge.requests ? { requests: bridge.requests } : {}) } };
  const lines: [string, number?][] = [
    ...(bridge.ready ? [[JSON.stringify({ ready: bridge.ready[1] }) + "\n", bridge.ready[0]] as [string, number]] : []),
    ...words.map(([at, text]): [string, number] => [JSON.stringify({ text }) + "\n", at]),
    [JSON.stringify(done) + "\n"],
  ];
  return stream(lines, began, "application/x-ndjson");
}

/** Each piece is given only when it is asked for, with the clock set to its time. */
function stream(pieces: [string, number?][], began: number, type: string) {
  let next = 0;
  return new Response(new ReadableStream({
    pull(controller) {
      const piece = pieces[next++];
      if (!piece) return controller.close();
      if (piece[1] !== undefined) vi.setSystemTime(began + piece[1]);
      controller.enqueue(new TextEncoder().encode(piece[0]));
    },
  }, { highWaterMark: 0 }), { headers: { "content-type": type } });
}

/** ready: when the bridge says Claude Code is ready, and how long it took to start. */
export type Bridge = { ready?: [atMs: number, startedMs: number]; answered?: string; requests?: object[] };

/** A turn of the owner's at the address given, and what the stand-in coach was asked for it. */
export async function turn(env: Env, origin: string, body: object, words: Said = [[0, "Go on."]], bridge: Bridge = {}) {
  const asked: Asked[] = [];
  const logged: Record<string, unknown>[] = [];
  const began = Date.parse("2026-12-29T12:00:00Z");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(began);
  vi.stubGlobal("fetch", async (url: unknown, init: { body: string }) => {
    const sent = JSON.parse(init.body) as Asked;
    asked.push(sent);
    const onBridge = String(url).endsWith("/coach");
    return onBridge ? local(sent.model, words, began, bridge) : live(sent.model, words, began);
  });
  const log = vi.spyOn(console, "log").mockImplementation((line) => { try { logged.push(JSON.parse(String(line))); } catch {} });
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const under: Promise<unknown>[] = [];
  try {
    const res = await worker.fetch(
      new Request(origin + "/api/turn", { method: "POST", headers: { authorization: "Bearer " + OWNER, "content-type": "application/json" }, body: JSON.stringify(body) }),
      env, { waitUntil: (p: Promise<unknown>) => under.push(p), passThroughOnException() {} } as unknown as ExecutionContext);
    const text = await res.text();
    await Promise.all(under);
    const end = text.startsWith("data: ") ? JSON.parse(text.trim().split("\n\n").at(-1)!.slice(6)).end : JSON.parse(text);
    return { status: (end.status as number | undefined) ?? res.status, end, asked, logged, turn: logged.find((l) => l.event === "turn") };
  } finally {
    log.mockRestore();
    error.mockRestore();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
}

export const TRAINING = { group: "islam", text: "Hello, coach." };
export const PRACTICE = { group: "islam", practice: { topic: "any" } };
