import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Blueprint #391, C14: the check of the local copy's request (pinned-claude.test.ts), run with no Claude Code named.

/** The check run by itself, as its own run of the tests. */
function check(required: boolean) {
  const env: NodeJS.ProcessEnv = { ...process.env, PINNED_CLAUDE_REQUIRED: required ? "1" : "", NO_COLOR: "1" };
  delete env.PINNED_CLAUDE_BIN;
  const run = spawnSync(process.execPath, [join("node_modules", "vitest", "vitest.mjs"), "run", "test/pinned-claude.test.ts"],
    { cwd: join(__dirname, ".."), env, encoding: "utf8", timeout: 60_000 });
  return { status: run.status, said: run.stdout + run.stderr };
}

describe("the check of the local copy's request, with no Claude Code named", () => {
  it("C14: is skipped in the site's own suite, and says so", () => {
    const { status, said } = check(false);
    expect(status).toBe(0);
    expect(said).toContain("Skipped: no Claude Code is named (PINNED_CLAUDE_BIN)");
    expect(said).toMatch(/Tests\s+\d+ skipped/);
  }, 90000);

  it("C14: fails as a step of its own, which requires one, and says why", () => {
    const { status, said } = check(true);
    expect(status).not.toBe(0);
    expect(said).toContain("The check needs Claude Code 2.1.353, named in PINNED_CLAUDE_BIN; it is not named.");
  }, 90000);
});
