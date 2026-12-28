import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KEEPS_ASKING_MS, fetchRules } from "../scripts/fetch-rules.mjs";

// Release run 51769552166: GitHub refused the rules index in two tries of its rounds, the copy of the site never
// started, and the release stopped. The script had asked once.

const URL = "https://raw.example/rules.md";
const RULES = "# Thought-and-Word Rules\n\nThe rules.";
const refusal = (status, headers) => () => new Response("", { status, headers });
const given = (text = RULES) => () => new Response(text);
const cut = () => { throw new TypeError("fetch failed", { cause: new Error("read ECONNRESET") }); };
// As Node has it where each of the host's addresses refuses: a cause with no message, only a code.
const unreached = () => { throw new TypeError("fetch failed", { cause: Object.assign(new AggregateError([]), { code: "ETIMEDOUT" }) }); };

/** GitHub's answers in turn, the last of them again and again; and when each request came, in seconds. */
function github(...answers) {
  const began = Date.now(), at = [];
  vi.stubGlobal("fetch", vi.fn(async () => {
    at.push((Date.now() - began) / 1000);
    return (answers.length > 1 ? answers.shift() : answers[0])();
  }));
  return at;
}

/** What asking comes to, however long it would take. */
async function outcome() {
  const asked = fetchRules(URL).then((text) => ({ text }), (error) => ({ error: error.message }));
  await vi.runAllTimersAsync();
  return asked;
}

describe("the rules index, when GitHub refuses it", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("is asked for once when it comes at once", async () => {
    const at = github(given());
    expect(await outcome()).toEqual({ text: RULES });
    expect(at).toEqual([0]);
  });

  it("is given up after 20 seconds where a request hangs", async () => {
    const limit = vi.spyOn(AbortSignal, "timeout");
    github(given());
    await outcome();
    expect(limit).toHaveBeenCalledWith(20_000);
    expect(fetch.mock.lastCall[1].signal).toBe(limit.mock.results[0].value);
  });

  it("is asked for again a minute after 'too many requests'", async () => {
    const at = github(refusal(429), given());
    expect(await outcome()).toEqual({ text: RULES });
    expect(at).toEqual([0, 60]);
  });

  it("is asked for again no sooner than GitHub says", async () => {
    const at = github(refusal(429, { "retry-after": "90" }), refusal(403, { "retry-after": "7" }), given());
    expect(await outcome()).toEqual({ text: RULES });
    expect(at).toEqual([0, 90, 100]);
  });

  it("is asked for again within seconds after a failure of GitHub's own or of the connection", async () => {
    const at = github(refusal(503), cut, given());
    expect(await outcome()).toEqual({ text: RULES });
    expect(at).toEqual([0, 5, 15]);
  });

  it("is not asked for again when the answer will not change", async () => {
    let at = github(refusal(404), given());
    expect((await outcome()).error).toMatch(/404/);
    expect(at).toEqual([0]);
    at = github(given("<html>Some other page</html>"), given());
    expect((await outcome()).error).toMatch(/not the rules index/);
    expect(at).toEqual([0]);
  });

  it.each([["429", refusal(429)], ["500", refusal(500)], ["read ECONNRESET", cut], ["ETIMEDOUT", unreached], ["429", refusal(429, { "retry-after": "3600" })]])(
    "is given up within the time it may take, naming the last answer: %s", async (said, answer) => {
      const at = github(answer);
      expect((await outcome()).error).toContain(said);
      expect(at.at(-1)).toBeLessThanOrEqual(KEEPS_ASKING_MS / 1000);
    });
});
