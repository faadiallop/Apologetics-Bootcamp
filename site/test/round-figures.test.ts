import { spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { LIVE, LOCAL, PRACTICE, TRAINING, site, turn } from "./coach-turn";
import type { Bridge, Said } from "./coach-turn";

// Blueprint #391, C4: a round's report gives the coach asked for, the model that answered, the cost, the largest
// request, and the times to the first word and to the first whole sentence, without Claude Code's own start.

const SITE = join(__dirname, "..");
const root = mkdtempSync(join(tmpdir(), "round-figures-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const times = async (words: Said, bridge?: Bridge, body: object = TRAINING) => {
  const done = await turn(site(bridge ? { COACH_ENGINE: "claude-code" } : {}), bridge ? LOCAL : LIVE, body, words, bridge);
  return [done.turn!.first_word_ms, done.turn!.first_sentence_ms];
};

describe("C4: the site's log of a turn", () => {
  it("C4: gives the time to the first whole sentence, cut at the mark that ends it and the space after", async () => {
    expect(await times([[500, "He says 3."], [700, "14 is pi"], [900, ".** "], [2000, "Go on."]])).toEqual([500, 900]);
  });

  it("C4: cuts it where the member's words begin or end", async () => {
    expect(await times([[500, "Here he is"], [800, " <member>"], [900, "Well"], [2000, " then.</member>"]])).toEqual([500, 800]);
    expect(await times([[500, "<member>Well"], [800, "</member>"], [2000, " Go on. "]])).toEqual([500, 800]);
  });

  it("C4: or at the end of the reply", async () => {
    expect(await times([[500, "Go"], [1500, " on."]])).toEqual([500, 1500]);
  });

  it("C4: takes Claude Code's own start off both times on the local copy", async () => {
    expect(await times([[5000, "Hello there"], [6000, ". "], [9000, "Go on."]], { ready: [3500, 3000] })).toEqual([2000, 3000]);
  });
});

describe("C4: a round's report", () => {
  const freePort = () => new Promise<number>((resolve) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });

  /** The report of a round (rounds/run.mjs) whose copy of the site writes these lines and stops. */
  const report = async (logged: object[]) => {
    const dir = join(root, "site");
    for (const part of ["local", "src", "rounds", "scripts", "schema.sql", "wrangler.jsonc", "coach.json"])
      cpSync(join(SITE, part), join(dir, part), { recursive: true, filter: (from) => !from.includes("node_modules") });
    mkdirSync(join(dir, "node_modules", "wrangler", "bin"), { recursive: true });
    const lines = logged.map((l) => JSON.stringify(l) + "\n").join("");
    writeFileSync(join(dir, "node_modules", "wrangler", "bin", "wrangler.js"),
      `if (process.argv[2] === "dev") { process.stdout.write(${JSON.stringify(lines)}); setTimeout(() => process.exit(1), 1500); }\n`);
    const out = join(dir, "report.json");
    const port = await freePort();
    const text = await new Promise<string>((resolve) => {
      const child = spawn(process.execPath, [join(dir, "rounds", "run.mjs"), "--port", String(port), "--coach", "haiku:low", "--out", out],
        { cwd: dir, env: { ...process.env, CLAUDE_BIN: process.execPath, CLAUDE_CONFIG_DIR: join(root, "claude-config") }, timeout: 90_000 });
      let text = "";
      child.stdout.on("data", (d) => (text += d));
      child.on("close", () => resolve(text));
    });
    return { text, json: JSON.parse((await import("node:fs")).readFileSync(out, "utf8")) };
  };

  it("C4: gives the coach, the models that answered, the cost, the largest request and both times", async () => {
    const answered = "claude-haiku-5-5-20261001";
    const done = await turn(site({ COACH_ENGINE: "claude-code", COACH: "haiku:low" }), LOCAL, PRACTICE, [[4000, "Here he is. "], [5000, "Go on."]], {
      ready: [3000, 2500], answered,
      requests: [{ input_tokens: 10, cache_read_input_tokens: 5000, cache_creation_input_tokens: 100 }, { input_tokens: 20, cache_read_input_tokens: 9000 }],
    });
    expect(done.turn).toMatchObject({ coach_models: [answered], largest_request_tokens: 9020 });

    // Ten turns, their times in no order: the median is the fifth, and nine in ten stay within the ninth.
    const ten = [7, 2, 10, 4, 1, 9, 3, 8, 5, 6].map((n) => ({ ...done.turn, first_word_ms: n * 100, first_sentence_ms: n * 1000 }));
    // A coaching made ready asks the coach too, apart from any turn.
    const made = { event: "coaching made ready", coach_models: ["claude-sonnet-5-5"], largest_request_tokens: 12345 };
    const { text, json } = await report([...ten, made]);
    expect(text).toContain("Coach asked for: `haiku:low`");
    expect(text).toContain(`Answered as the coach: \`${answered}\`, \`claude-sonnet-5-5\``);
    expect(text).toContain("Largest request: 12345 tokens in");
    expect(text).toContain("Cost: not read");
    expect(text).toContain("First word: median 500 ms, nine replies in ten within 900 ms");
    expect(text).toContain("First whole sentence: median 5000 ms, nine replies in ten within 9000 ms");
    expect(json.figures).toEqual({ models: [answered, "claude-sonnet-5-5"], largest_request_tokens: 12345,
      first_word_ms: { median: 500, p90: 900 }, first_sentence_ms: { median: 5000, p90: 9000 } });
  }, 120_000);
});
