import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { useCommand } from "./stand-in-claude";

// Every test that can be is asked of the site's coach (blueprint #391, D9), by a dry run of the command.

const command = useCommand();
const APP = ["asks-for-material-without-naming-the-fetch", "goes-on-quietly-when-github-fails", "reads-the-bank-before-playing-the-member"];
const ALL = readdirSync("../measure/evals");

type Entry = { test: string; request: { system: string[]; messages: { role: string; content: string }[] } };
const dryRun = async (tests: string, coach = "site") => {
  const run = await command.ask(tests, coach, { more: ["--dry-run"] });
  expect(run.code, run.output).toBe(0);
  return { ...run, requests: run.data.requests as Entry[] };
};

describe("C21: a dry run of every conversation test the site's way", { timeout: 120000 }, () => {
  it("C21: writes a request for each of the 42 and names the three that stay", async () => {
    const run = await dryRun("all");
    expect(ALL).toHaveLength(45);
    expect([...new Set(run.requests.map((r) => r.test))].sort()).toEqual(ALL.filter((t) => !APP.includes(t)).sort());
    expect(new Set(run.requests.map((r) => r.test)).size).toBe(42);
    for (const test of APP) expect(run.output).toContain(test);
    expect(run.data.not_asked).toEqual(APP);
    expect(run.calls).toEqual([]);
  });
});
