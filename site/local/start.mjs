import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkCoach, coachNamed, coachSaid } from "../src/coach-name.mjs";

const SITE = join(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const port = arg("--port", "8787");
const state = arg("--state", process.platform === "win32" ? "C:\\wstate" : join(SITE, ".wrangler", "local-state"));
// A coach for this run alone, by name, such as --coach haiku:low; without one, the setting's (coach.json). Either is
// checked here, before anything starts.
const named = process.argv.includes("--coach") ? (process.argv[process.argv.indexOf("--coach") + 1] ?? "") : null;
let coaches;
try {
  if (named !== null) coaches = `${coachSaid(coachNamed(named))}, in training and in practice`;
  else {
    const setting = JSON.parse(readFileSync(join(SITE, "coach.json"), "utf8"));
    coaches = `${coachSaid(checkCoach(setting.training))} in training, ${coachSaid(checkCoach(setting.practice))} in practice`;
  }
} catch (error) {
  console.error(error.message);
  process.exit(2);
}
console.log(`Coach: ${coaches}`);
const wrangler = join(SITE, "node_modules", "wrangler", "bin", "wrangler.js");
if (!existsSync(wrangler)) {
  console.error('Wrangler is not installed here yet. Run "npm install" in the site folder first.');
  process.exit(1);
}

const children = [];
const start = (label, args) => {
  const child = spawn(process.execPath, args, { cwd: SITE, stdio: "inherit" });
  child.on("exit", (code) => {
    console.log(`${label} stopped${code ? ` (exit ${code})` : ""}.`);
    stopAll(code ?? 0);
  });
  children.push(child);
};

let stopping = false;
function stopAll(code) {
  if (stopping) return;
  stopping = true;
  for (const c of children) {
    if (c.exitCode !== null) continue;
    if (process.platform === "win32") spawn("taskkill", ["/pid", String(c.pid), "/T", "/F"], { stdio: "ignore" });
    else c.kill("SIGTERM");
  }
  setTimeout(() => process.exit(code), 1500);
}
process.on("SIGINT", () => stopAll(0));
process.on("SIGTERM", () => stopAll(0));

start("The coach bridge", [join(SITE, "local", "coach-bridge.mjs")]);
start("The site", [wrangler, "dev", "--ip", "127.0.0.1", "--port", port, "--persist-to", state, "--var", "COACH_ENGINE:claude-code", ...(named !== null ? ["--var", `COACH:${named}`] : [])]);
console.log(`\nOpen http://127.0.0.1:${port} and sign in with the OWNER_TOKEN in site/.dev.vars. Ctrl+C stops both.\n`);
