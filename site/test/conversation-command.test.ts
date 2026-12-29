import { readdirSync, readFileSync } from "node:fs";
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

  it("a test that the table does not ask the site's way stops the run and is named", async () => {
    const run = await command.ask(`${TEST},ends-the-round-when-the-goal-is-met`, "site");
    expect(run.code).not.toBe(0);
    expect(run.output).toContain("ends-the-round-when-the-goal-is-met");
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
