// Running a round (rounds/run.mjs) with stand-ins, for the tests that do.
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { join } from "node:path";

// The round's own words where something answers on its port, and Node's where its coach bridge cannot have the next.
const PORT_TAKEN = /Something is already serving http|address already in use/;

/** The setting of each test that runs a round: two more tries at most, and only where a port was taken. A port picked
 *  beforehand can be taken before the round opens it, so each try picks its ports anew. */
export const ROUND_RETRY = { retry: { count: 2, condition: PORT_TAKEN } };

export const freePort = () => new Promise<number>((resolve) => {
  const server = createServer();
  server.listen(0, "127.0.0.1", () => {
    const { port } = server.address() as { port: number };
    server.close(() => resolve(port));
  });
});

/** A round of the copy of the site in DIR, and what it printed: its report (stdout), and both outputs together (out).
 *  A round that never starts its copy of the site fails with all of that, unless it is meant to stop early. */
export async function runRound(dir: string, port: number, args: string[] = [], { env = {}, stopsEarly = false }: { env?: NodeJS.ProcessEnv; stopsEarly?: boolean } = {}) {
  const done = await new Promise<{ status: number | null; stdout: string; out: string }>((resolve) => {
    const child = spawn(process.execPath, [join(dir, "rounds", "run.mjs"), "--port", String(port), ...args],
      { cwd: dir, env: { ...process.env, CLAUDE_BIN: process.execPath, ...env }, timeout: 90_000 });
    let stdout = "", out = "";
    child.stdout.on("data", (d) => { stdout += d; out += d; });
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (status) => resolve({ status, stdout, out }));
  });
  // The round's progress line once its coach bridge is up and it has set its copy of the site going.
  if (!stopsEarly && !done.out.includes("[round] Starting the site"))
    throw new Error(`The round never started its copy of the site. It printed:\n${done.out}`);
  return done;
}
