// Waiting on a program that a round has started, such as its copy of the site.

/** Keeps the end of what a program says, as its log(): enough for a start that fails, where Wrangler prints the line
 *  that names the cause and then some 6,000 characters more. */
export function keepLog(program) {
  let log = "";
  const keep = (d) => { log = (log + d).slice(-20_000); };
  // As text, so that a character whose bytes come in two pieces is read whole, here and by whoever listens after.
  program.stdout.setEncoding("utf8").on("data", keep);
  program.stderr.setEncoding("utf8").on("data", keep);
  program.log = () => log;
  return program;
}

// "Error: ...", "TypeError: ...", "Error [ERR_MODULE_NOT_FOUND]: ...", and Wrangler's own mark.
const NAMES_AN_ERROR = /Error(?: \[\w+\])?: |\[ERROR\]/;

/** Waits until TEST holds, for at most MS. A program that has ended is waited for no longer: release run 51769552166
 *  went on asking one for two minutes, then gave the last of what it had printed, which named no cause. The failure now
 *  gives two things: the first line that names an error, which is the cause when a program fails as it starts, and the
 *  program's last words, which hold the cause when it fails later. A report prints 2,000 characters, so a long line is cut. */
export async function waitFor(test, ms, what, every = 1000, program = null) {
  const end = Date.now() + ms;
  const said = () => program?.log?.().replace(/\x1b\[[0-9;]*m/g, "") ?? "";
  while (Date.now() < end) {
    const ended = program && (program.exitCode !== null || program.signalCode !== null);
    if (await test()) return;
    if (ended) {
      const error = said().split("\n").find((line) => NAMES_AN_ERROR.test(line))?.trim().slice(0, 300) ?? "";
      throw new Error(`Gave up waiting for ${what}: its program has ended. ${error}\n${said().slice(-1500)}`);
    }
    await new Promise((r) => setTimeout(r, every));
  }
  throw new Error(`Gave up waiting for ${what}.` + (said() && "\n" + said().slice(-1500)));
}
