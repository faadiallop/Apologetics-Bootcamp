import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/index";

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
  it("carries eot_threshold=0.9, eot_timeout_ms=2000 and keyterm=Injil", async () => {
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

    const settings = Object.fromEntries(Object.entries(given[0].input).map(([k, v]) => [k, String(v)]));
    expect(settings).toMatchObject({ eot_threshold: "0.9", eot_timeout_ms: "2000", keyterm: "Injil" });
  });
});
