import { readFileSync } from "node:fs";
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
