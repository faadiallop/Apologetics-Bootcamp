import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { freePort, ROUND_RETRY, runRound } from "./round";

// Blueprint #674: a round in the tests survives a taken port, and says why when it fails.

const SITE = join(__dirname, "..");
const root = mkdtempSync(join(tmpdir(), "round-ports-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

/** A copy of the site whose copy of the site, for the round, is a wrangler that stops at once. */
function copy(name: string) {
  const dir = join(root, name);
  for (const part of ["local", "src", "rounds", "scripts", "schema.sql", "wrangler.jsonc", "coach.json"])
    cpSync(join(SITE, part), join(dir, part), { recursive: true, filter: (from) => !from.includes("node_modules") });
  mkdirSync(join(dir, "node_modules", "wrangler", "bin"), { recursive: true });
  writeFileSync(join(dir, "node_modules", "wrangler", "bin", "wrangler.js"), `if (process.argv[2] === "dev") process.exit(1);\n`);
  return dir;
}

/** Another program on PORT. It answers 404: a 200 on the port after the round's own would pass for its coach bridge. */
const hold = (port: number) => new Promise<{ close: () => void }>((resolve, reject) => {
  const server = createServer((_, res) => { res.writeHead(404); res.end(); });
  server.on("error", reject);
  server.listen(port, "127.0.0.1", () => resolve({ close: () => { server.closeAllConnections(); server.close(); } }));
});

describe("a round whose port another program has taken", () => {
  it("C3: fails with all that it printed, on both outputs", async () => {
    const port = await freePort();
    const holder = await hold(port + 1);
    try {
      const failure = await runRound(copy("says-why"), port).then(() => null, (error: Error) => error.message);
      expect(failure).toContain("address already in use");
      // The progress line is on the round's other output from its report.
      expect(failure).toContain("Starting the coach bridge");
      expect(failure).toContain("## Site round:");
    } finally { holder.close(); }
  }, 120_000);

  for (const [which, offset] of [["the port the round is given", 0], ["the port after it, for its coach bridge", 1]] as const) {
    let held = false, tries = 0;
    it(`C1: held on the first try only, ${which}: a later try starts the copy of the site`, { ...ROUND_RETRY, timeout: 120_000 }, async () => {
      const port = await freePort();
      const holder = held ? null : await hold(port + offset);
      held = true;
      tries++;
      try {
        await runRound(copy(`held-${offset}`), port);
      } finally { holder?.close(); }
      expect(tries).toBeGreaterThan(1);
    });
  }

  it("C2: a round that ends for another cause does not meet the condition for another try", async () => {
    const dir = copy("other-cause");
    writeFileSync(join(dir, "local", "coach-bridge.mjs"), `throw new Error("the bridge broke");\n`);
    const failure = await runRound(dir, await freePort()).then(() => null, (error: Error) => error.message);
    expect(failure).toContain("the bridge broke");
    // Vitest tries again where the condition matches the failure's message.
    expect(ROUND_RETRY.retry).toHaveProperty("condition");
    expect(failure).not.toMatch((ROUND_RETRY.retry as { condition?: RegExp }).condition!);
  }, 120_000);
});
