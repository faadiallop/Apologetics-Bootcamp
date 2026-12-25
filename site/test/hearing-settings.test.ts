import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/index";
import { WORDS } from "../src/listen";
import { END_OF_TURN_CONFIDENCE, END_OF_TURN_TIMEOUT_MS, KEY_TERMS } from "../src/stream";

const OWNER = "o".repeat(40);

class FakeSocket {
  binaryType = "blob";
  private handlers: Record<string, ((e: { data?: unknown }) => void)[]> = {};
  accept() {}
  send() {}
  close() { this.fire("close"); }
  addEventListener(type: string, handler: (e: { data?: unknown }) => void) { (this.handlers[type] ??= []).push(handler); }
  fire(type: string, data?: unknown) { for (const h of this.handlers[type] ?? []) h({ data }); }
}

class FakeWebSocketPair {
  0 = new FakeSocket();
  1 = new FakeSocket();
}

class WorkersResponse extends Response {
  #switching: boolean;
  constructor(body?: BodyInit | null, init?: ResponseInit) {
    const switching = init?.status === 101;
    super(body, switching ? { ...init, status: 200 } : init);
    this.#switching = switching;
  }
  get status() { return this.#switching ? 101 : super.status; }
}

function env(given: { model: string; input: Record<string, unknown>; options?: unknown }[]): Env {
  const statement = () => ({
    bind: () => statement(),
    first: async () => null,
    all: async () => ({ results: [] }),
    run: async () => ({ meta: { changes: 1 } }),
  });
  const AI = {
    run: async (model: string, input: Record<string, unknown>, options?: unknown) => {
      given.push({ model, input, options });
      return { webSocket: new FakeSocket() };
    },
  };
  return { DB: { prepare: statement }, OWNER_TOKEN: OWNER, HEARING: "flux", AI } as unknown as Env;
}

afterEach(() => vi.unstubAllGlobals());

describe("C2: the hearing model is opened with the settings tuned by listening", () => {
  it("carries eot_threshold=0.9, eot_timeout_ms=2000 and every key term", async () => {
    let pair: FakeWebSocketPair | undefined;
    vi.stubGlobal("WebSocketPair", class extends FakeWebSocketPair { constructor() { super(); pair = this; } });
    vi.stubGlobal("Response", WorkersResponse);
    const given: { model: string; input: Record<string, unknown>; options?: unknown }[] = [];

    const res = await worker.fetch(
      new Request("https://site.test/api/listen-stream", { headers: { upgrade: "websocket" } }),
      env(given),
      { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext,
    );
    expect(res.status).toBe(101);
    pair![1].fire("message", JSON.stringify({ token: OWNER, session_id: "s1" }));
    await vi.waitFor(() => expect(given).toHaveLength(1));
    pair![1].fire("close");

    const { keyterm, ...rest } = given[0].input;
    const settings = Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, String(v)]));
    expect(settings).toMatchObject({ eot_threshold: "0.9", eot_timeout_ms: "2000" });
    // Flux takes several key terms as a list (tried on Workers AI, Dec 15, 2026): one string carries one term.
    expect(keyterm).toEqual(expect.arrayContaining(["Injil", "Tawrat", "Zabur", "Watchtower", "Tanakh", "Theotokos"]));
  });
});

describe("C1: the hearing settings are named", () => {
  it("ends a turn at 0.9 confidence or 2000 ms after the last word, listening for Injil", () => {
    expect(END_OF_TURN_CONFIDENCE).toBe(0.9);
    expect(END_OF_TURN_TIMEOUT_MS).toBe(2000);
    expect(KEY_TERMS).toContain("Injil");
  });

  it("gives both hearings the same key terms", () => {
    expect(KEY_TERMS.length).toBeGreaterThan(1);
    for (const term of KEY_TERMS) expect(WORDS).toContain(term);
    expect(WORDS.replace(/\.$/, "").split(", ")).toEqual([...KEY_TERMS]);
  });
});

describe("C6: both hearings listen for the Jewish material's names", () => {
  it("gives Flux and Whisper \"Ezekiel\" and \"forbidden chapter\", within 500 characters", () => {
    for (const term of ["Ezekiel", "forbidden chapter"]) {
      expect(KEY_TERMS).toContain(term);
      expect(WORDS).toContain(term);
    }
    expect(WORDS.length).toBeLessThanOrEqual(500);
  });
});

// The Hebrew Israelites' material teaches a trainee the names that many camps give God and Jesus, so he may say them.
describe("both hearings listen for the names many Israelite camps give God and Jesus", () => {
  it("gives Flux and Whisper \"Yahawah\" and \"Yahawashi\", within 500 characters", () => {
    for (const term of ["Yahawah", "Yahawashi"]) {
      expect(KEY_TERMS).toContain(term);
      expect(WORDS).toContain(term);
    }
    expect(WORDS.length).toBeLessThanOrEqual(500);
  });
});
