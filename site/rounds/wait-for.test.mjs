import { spawn } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import { keepLog, waitFor } from "./wait-for.mjs";

// Release run 51769552166: the copy of the site ended as it started, and the round waited two minutes for it, then
// gave the last lines of the error object Wrangler had printed, which name no cause.

const running = [];
const program = (code) => {
  const p = keepLog(spawn(process.execPath, ["-e", code], { stdio: ["ignore", "pipe", "pipe"] }));
  running.push(p);
  return p;
};
afterEach(() => { for (const p of running.splice(0)) p.kill(); });
const never = async () => false;
const firstWords = (p) => new Promise((heard) => { p.stdout.once("data", heard); p.stderr.once("data", heard); });
const failure = (waiting) => waiting.then(() => "it did not fail", (error) => error.message);

describe("waiting on a program", () => {
  it("ends as soon as the program has, and names the cause first", async () => {
    const p = program(`
      console.error("[custom build]   if (!res.ok) throw new Error(\`could not fetch the rules index\`)");
      console.error("[custom build] \\u001b[31mError: could not fetch the rules index: 429 from \\u001b[4mhttps://raw.example/\\u001b[0m");
      console.error("[Symbol(kBytesRead)]: 627,\\n".repeat(300));
      process.exitCode = 1;`);
    const began = Date.now();
    const said = await failure(waitFor(never, 60_000, "the local site to start", 50, p));
    expect(Date.now() - began).toBeLessThan(20_000);
    expect(said.split("\n")[0]).toMatch(/^Gave up waiting for the local site to start: its program has ended\. .*Error: could not fetch the rules index: 429 from https:\/\/raw\.example\/$/);
  }, 30_000);

  it("ends when the program was killed, with the line that Wrangler marks as an error", async () => {
    const p = program(`console.error("X [ERROR] The address is in use"); setInterval(() => {}, 1000)`);
    await firstWords(p);
    p.kill("SIGKILL");
    const said = await failure(waitFor(never, 60_000, "the local site to start", 50, p));
    expect(said).toMatch(/^Gave up waiting for the local site to start: its program has ended\. X \[ERROR\] The address is in use\n/);
  }, 30_000);

  it("gives its last words too, since an older error may not be why it ended", async () => {
    const said = await failure(waitFor(never, 60_000, "the next reply", 50, program(`
      console.log(JSON.stringify({ event: "coach not warmed", error: "Error: an older one" + ", at length".repeat(90) }));
      console.log("GET /api/groups 200 OK\\n".repeat(90));
      console.error("FATAL ERROR: out of memory");`)));
    expect(said.slice(0, 2000)).toContain("FATAL ERROR: out of memory"); // run.mjs prints no more of it
  }, 30_000);

  it("knows an error by its kind and by its code", async () => {
    for (const line of ["TypeError: rules is not iterable", "Error [ERR_MODULE_NOT_FOUND]: Cannot find module './rules.mjs'"]) {
      const said = await failure(waitFor(never, 60_000, "the local site to start", 50, program(`
        console.error(${JSON.stringify(line)});
        console.error("[Symbol(kBytesRead)]: 627,\\n".repeat(300));`)));
      expect(said.split("\n")[0]).toContain(line);
    }
  }, 30_000);

  it("ends with its last words when it named no error", async () => {
    const said = await failure(waitFor(never, 60_000, "the coach bridge to start", 50, program(`console.log("Listening is not allowed here")`)));
    expect(said).toMatch(/the coach bridge to start: its program has ended\.[\s\S]*Listening is not allowed here/);
  }, 30_000);

  it("goes on while the program does, to its time limit", async () => {
    const p = program(`console.log("Still building"); setInterval(() => {}, 1000)`);
    await firstWords(p);
    const said = await failure(waitFor(never, 1500, "the local site to start", 50, p));
    expect(said).toMatch(/^Gave up waiting for the local site to start\.\n/);
    expect(said).toContain("Still building");
  }, 30_000);

  it("ends well once what it waits for has come, though the program has ended", async () => {
    const p = program("");
    await new Promise((ended) => p.on("close", ended));
    let asked = 0;
    await waitFor(async () => ++asked === 1, 5000, "the last reply to be read", 50, p);
    expect(asked).toBe(1);
  }, 30_000);
});
