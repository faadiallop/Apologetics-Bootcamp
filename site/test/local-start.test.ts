import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const root = mkdtempSync(join(tmpdir(), "local-start-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

function run(): string[] {
  mkdirSync(join(root, "local"), { recursive: true });
  mkdirSync(join(root, "node_modules", "wrangler", "bin"), { recursive: true });
  copyFileSync(join(__dirname, "..", "local", "start.mjs"), join(root, "local", "start.mjs"));
  mkdirSync(join(root, "src"), { recursive: true });
  copyFileSync(join(__dirname, "..", "src", "coach-name.mjs"), join(root, "src", "coach-name.mjs"));
  writeFileSync(join(root, "coach.json"), JSON.stringify({ training: { model: "claude-sonnet-5-5", effort: "low", thinking: true, helps: false },
    practice: { model: "claude-sonnet-5-5", effort: "low", thinking: true, helps: false } }));
  writeFileSync(join(root, "local", "coach-bridge.mjs"), "setInterval(() => {}, 1000);\n");
  const record = join(root, "wrangler-args.json");
  writeFileSync(
    join(root, "node_modules", "wrangler", "bin", "wrangler.js"),
    `require("node:fs").writeFileSync(${JSON.stringify(record)}, JSON.stringify(process.argv.slice(2)));\n`,
  );
  const done = spawnSync(process.execPath, [join(root, "local", "start.mjs")], { cwd: root, timeout: 15000, encoding: "utf8" });
  expect(done.status).toBe(0);
  return JSON.parse(readFileSync(record, "utf8")) as string[];
}

describe("npm run local starts the site (local/start.mjs)", () => {
  it("runs wrangler dev without --local, which would keep the trainee's voice from Workers AI", () => {
    const args = run();
    expect(args[0]).toBe("dev");
    expect(args).not.toContain("--local");
    expect(args).toContain("COACH_ENGINE:claude-code");
  }, 20000);
});
