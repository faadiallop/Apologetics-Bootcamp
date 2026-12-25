// Waiting on a program that a round has started, such as its copy of the site.

/** Keeps the end of what a program says, as its log(): enough for a start that fails, where Wrangler prints the line
 *  that names the cause and then some 6,000 characters more. */
export function keepLog(program) {
  let log = "";
  const keep = (d) => { log = (log + d).slice(-20_000); };
  program.stdout.on("data", keep);
  program.stderr.on("data", keep);
  program.log = () => log;
  return program;
}

const NAMES_A_CAUSE = /\bError: |\[ERROR\]/;

/** Waits until TEST holds, for at most MS. A program that has ended is waited for no longer: release run 51769552166
 *  went on asking one for two minutes, then gave the last of what it had printed, which named no cause. */
export async function waitFor(test, ms, what, every = 1000, program = null) {
  const end = Date.now() + ms;
  const said = () => program?.log?.().replace(/\x1b\[[0-9;]*m/g, "") ?? "";
  while (Date.now() < end) {
    const ended = program && (program.exitCode !== null || program.signalCode !== null);
    if (await test()) return;
    if (ended) {
      const cause = said().split("\n").find((line) => NAMES_A_CAUSE.test(line))?.trim();
      throw new Error(`Gave up waiting for ${what}: its program has ended. ${cause ?? said().slice(-1500)}`);
    }
    await new Promise((r) => setTimeout(r, every));
  }
  throw new Error(`Gave up waiting for ${what}.` + (said() && "\n" + said().slice(-1500)));
}
