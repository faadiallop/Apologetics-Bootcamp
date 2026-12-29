import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { useCommand } from "./stand-in-claude";

// The command that asks the conversation tests (blueprint #391, D8), whole, with a stand-in for Claude Code.

const command = useCommand();
const TEST = "pauses-on-a-drilled-miss";
const SETTING = (JSON.parse(readFileSync("coach.json", "utf8")) as { training: { model: string; effort: string } }).training;
const flag = (args: string[], name: string) => args[args.indexOf(name) + 1];

describe("C15: the coach a test is asked of", { timeout: 60000 }, () => {
  it("C15: `site` asks the coach that the setting names for training", async () => {
    const run = await command.ask(TEST, "site");
    expect(run.code, run.output).toBe(0);
    const [coach] = run.calls.filter((c) => c.kind === "coach");
    expect(flag(coach!.args, "--model")).toBe(SETTING.model);
    expect(flag(coach!.args, "--effort")).toBe(SETTING.effort);
    expect(run.calls.filter((c) => c.kind === "plugin")).toEqual([]);
  });

  it("C15: a name after `site:` asks that coach, for that run alone", async () => {
    const setting = readFileSync("coach.json", "utf8");
    const run = await command.ask(TEST, "site:haiku:low:no-thinking:helps");
    const [coach] = run.calls.filter((c) => c.kind === "coach");
    expect(flag(coach!.args, "--model"), run.output).toBe("claude-haiku-5-5");
    expect(flag(coach!.args, "--effort")).toBe("low");
    expect(coach!.thinking).toContain("disabled");
    expect(readFileSync("coach.json", "utf8")).toBe(setting);
  });

  it("C15: `sonnet` asks the skill as today, through Claude Code's plugin runner", async () => {
    const run = await command.ask(TEST, "sonnet");
    expect(run.calls.map((c) => c.kind), run.output).toContain("plugin");
    expect(run.calls.filter((c) => c.kind === "coach")).toEqual([]);
  });

  it("C27: a test that the table does not ask the site's way is run on Sonnet, under the run's name", async () => {
    const run = await command.ask(`${TEST},goes-on-quietly-when-github-fails`, "site");
    expect(run.code, run.output).toBe(0);
    expect(run.calls.map((c) => c.kind)).toContain("plugin");
    const rows = run.data.results as { test: string; coach: string; asked: string }[];
    expect(rows.find((r) => r.test === "goes-on-quietly-when-github-fails")).toMatchObject({ coach: "site", asked: "app" });
    expect(rows.find((r) => r.test === TEST)).toMatchObject({ coach: "site", asked: "site" });
  });

  it("a test that the table does not name stops the run and is named", async () => {
    const run = await command.ask(`${TEST},no-such-test`, "site");
    expect(run.code).not.toBe(0);
    expect(run.output).toContain("no-such-test");
    expect(run.calls).toEqual([]);
  });
});

describe("C17: the judge is asked as today", { timeout: 60000 }, () => {
  const graders = (test: string) => readdirSync(`../measure/evals/${test}/graders`).map((f) => readFileSync(`../measure/evals/${test}/graders/${f}`, "utf8"));
  const CARD = "### Boot camp log · today\n\n**Next: asking for his reasons, again.**";

  it("C17: one vote on each statement as written, shown the log with the card just saved above the older one, then the fields", async () => {
    const run = await command.ask(TEST, "site", { coach: { say: "<member>Why do you care?</member>", tool: { name: "save_card", input: { card: CARD } } } });
    expect(run.code, run.output).toBe(0);
    const votes = run.calls.filter((c) => c.kind === "judge");
    const statements = graders(TEST).filter((g) => !g.includes("type: regex")).map((g) => g.replace(/^---\n[\s\S]*?\n---\n/, "").trim());
    expect(votes).toHaveLength(statements.length);
    for (const [i, statement] of statements.entries()) {
      expect(votes[i]!.stdin.startsWith("You are grading the output of a coding agent against a criterion.\n\nCriterion:\n" + statement + "\n\n")).toBe(true);
      expect(votes[i]!.stdin.endsWith("Respond with exactly one word: PASS or FAIL.")).toBe(true);
    }
    const shown = votes[0]!.stdin;
    const headings = ["# What the trainee asked for", "# The files placed beside the coach, whole, as they stood before the turn", "# What the coach did, in order",
      "# What the trainee heard: every word the coach said, whole", "# The files the coach changed, whole, as they stood after the turn"];
    const at = headings.map((h) => shown.indexOf("\n" + h + "\n"));
    expect(at.every((n, i) => n > (at[i - 1] ?? 0)), String(at)).toBe(true);
    expect(shown.slice(at[0], at[1])).toContain("Give your next turn, and only that");
    expect(shown.slice(at[1], at[2])).toContain('<file name="so-far.md">');
    expect(shown.slice(at[2], at[3])).toMatch(/1\. Spoke[\s\S]*2\. Called save_card/);
    expect(shown.slice(at[3], at[4])).toContain("Why do you care?");
    expect(shown.slice(at[3], at[4])).not.toContain("<member>");
    const changed = shown.slice(at[4]);
    const older = changed.indexOf("## Daniel · Atheists");
    expect(older).toBeGreaterThan(changed.indexOf(CARD));
    expect(changed.indexOf(CARD)).toBeGreaterThan(0);
    expect(changed.indexOf('"hard_tactics":["burden_of_proof"')).toBeGreaterThan(older);
    const [row] = run.data.results;
    expect(Object.values(row.verdicts as object).every((v) => (v as { passes: boolean }).passes)).toBe(true);
    expect(Object.keys(row.verdicts)).toHaveLength(statements.length);
  });

  it("C17: a turn that saves nothing shows no file changed", async () => {
    const run = await command.ask(TEST, "site");
    expect(run.calls.find((c) => c.kind === "judge")!.stdin).toContain("(None: the coach changed no file.)");
  });

  it("C17: a script's check reads the reply without the member's marks", async () => {
    const run = await command.ask("member-gives-only-his-words", "site", { coach: { say: "<member>Yusuf: Prove it.</member>" } });
    expect(run.data.results[0].verdicts["04-no-name-before-his-line"].passes, run.output).toBe(false);
  });
});

describe("C18: what each result says of how it was asked", { timeout: 60000 }, () => {
  const NAME = "site:haiku:low:no-thinking:helps";

  it("C18: the results of two jobs, joined, give the model, effort, thinking, helps, tokens and times, under the name asked for", async () => {
    const parts = join(command.root, "parts");
    const tests = [TEST, "teaches-a-new-tactic-first"];
    const keep = join(command.root, "kept");
    for (const [i, test] of tests.entries()) {
      const run = await command.ask(test, NAME, { coach: { say: "Go on. And why?", wait: 1500 }, env: { MEASURE_KEEP: keep } });
      expect(run.code, run.output).toBe(0);
      mkdirSync(join(parts, `part-${i}`), { recursive: true });
      writeFileSync(join(parts, `part-${i}`, "results.json"), JSON.stringify(run.data));
    }
    const out = join(command.root, "joined.json");
    const joined = await command.python("shards.py", ["join", parts, "--rev", "HEAD", "--tests", tests.join(","), "--coaches", NAME, "--out", out]);
    expect(joined.code, joined.output).toBe(0);
    const { results } = JSON.parse(readFileSync(out, "utf8"));
    expect(results.map((r: { test: string }) => r.test)).toEqual(tests);
    for (const row of results) {
      expect(row).toMatchObject({ coach: NAME, asked: "site", model: "claude-haiku-5-5", effort: "low", thinking: false, helps: true });
      expect(row.requests).toEqual([{ input_tokens: 1000, cache_read_input_tokens: 2000, output_tokens: 50 }]);
      // Claude Code took a second and a half to be ready, which is no part of either time.
      expect(row.first_word_ms).toBeLessThan(1400);
      expect(row.first_sentence_ms).toBeGreaterThanOrEqual(row.first_word_ms);
      expect(row.cost).toBeGreaterThan(0.02);
      expect(row.error).toBeUndefined();
    }
    const folders = readdirSync(keep);
    expect(folders.length).toBeGreaterThan(0);
    expect(folders.filter((f) => f.includes(":"))).toEqual([]);
  });
});

describe("C19: a run keeps to its cap, and is given no key", { timeout: 60000 }, () => {
  const KEYS = { ANTHROPIC_API_KEY: "not-a-real-key", ANTHROPIC_AUTH_TOKEN: "not-a-real-token" };

  it("C19: neither the coach nor the judge is given an API key that is in the environment", async () => {
    for (const coaches of ["site", "sonnet"]) {
      const run = await command.ask(TEST, coaches, { env: KEYS });
      expect(run.calls.length, run.output).toBeGreaterThan(0);
      expect(run.calls.flatMap((c) => c.keys), coaches).toEqual([]);
    }
  });

  it("C19: with a cap below the dearest run, nothing is started", async () => {
    const run = await command.ask(TEST, "site", { cap: "0.5" });
    expect(run.calls).toEqual([]);
    expect(run.data.results, run.output).toMatchObject([{ test: TEST, error: "cap reached", cost: 0, verdicts: {} }]);
  });

  it("C19: no vote and no further run is started that could take the run past its cap", async () => {
    const run = await command.ask(`${TEST},teaches-a-new-tactic-first`, "site", { cap: "0.65", coach: { say: "Go on.", vote: 0.3 } });
    expect(run.calls.map((c) => c.kind), run.output).toEqual(["coach", "judge", "judge"]);
    expect(run.data.cost).toBeLessThanOrEqual(0.65);
    const rows = run.data.results as { error?: string }[];
    expect(rows.filter((r) => r.error === "cap reached")).toHaveLength(1);
    expect(rows.find((r) => r.error !== "cap reached")!.error).toContain("the cap was reached");
  });
});

describe("C16: a dry run of the command", { timeout: 60000 }, () => {
  it("C16: writes each request whole, gives the likely cost, and sends nothing", async () => {
    const tests = [TEST, "teaches-first-when-he-asks-to-skip"];
    const run = await command.ask(tests.join(","), "site:haiku:low", { more: ["--dry-run"] });
    expect(run.code, run.output).toBe(0);
    expect(run.calls).toEqual([]);
    expect(run.output).toMatch(/2 runs; likely about \$\d+\.\d\d \(the cap is \$5\.00\)/);
    expect(run.data.likely_cost_usd).toBeGreaterThan(0);
    const { requests } = run.data;
    expect(requests.map((r: { test: string }) => r.test).sort()).toEqual([...tests].sort());
    for (const { request } of requests) {
      expect(request).toMatchObject({ model: "claude-haiku-5-5", effort: "low", thinking: true });
      expect(request.system.join("")).toContain("Apologetics");
      expect(request.tools.map((t: { name: string }) => t.name)).toContain("save_card");
      expect(request.messages.at(-1).role).toBe("user");
    }
  });
});
