// Router cases: moments of a round, each with the route the router must choose there.
//
// Each case is a round so far, ending with the trainee's latest line, and the route expected.
// The router's own prompt (prompts/router.md) is given to the router's model (Haiku, at low
// effort, as the site runs it), with the round and the card laid out as src/anthropic.ts lays
// them out. Each case is asked several times, since the model does not answer alike every time,
// and passes only when every answer has the expected route (and kind, where one is named).
//
// It runs through Claude Code, on the author's subscription, so it is paid for and is run by hand:
//   from site/: node rounds/router-cases.mjs [--runs 3] [--case name] [--prompt prompts/router.md]
// It exits 0 when every case passed, and 1 otherwise.

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { claudeCommand } from "./claude-cli.mjs";

const ISLAM_CARD = `Group: Islam
Next: step 2, asking for reasons.
Cleared: step 1, asking what he means.`;

// The coach's setup and the first turns are written for these cases; from the trainee's invitation
// to hear Isa in the Injil on, the words are the author's own test of 30 November 2026.
const PARK_BENCH = [
  "**Coach:** You're on a park bench next to Yusuf, a Muslim in his twenties, who tells you the Injil was changed. Your goal: ask him for his reasons until he gives them, in about three turns. Your tactic is step 2, asking for reasons: a hit is any question that asks why he holds his view.",
  "**Member:** Nice day for it. You're a Christian, aren't you? You know your Bible was changed over the years, friend.",
  "**Trainee:** What makes you think it was changed?",
  "**Member:** The Qur'an says the people of the book changed their scripture. My teacher showed me.",
  "**Trainee:** Do you remember where the Qur'an says that?",
  "**Member:** Not the verse, no. That's my reason, friend: the Qur'an says it, and my teacher showed me. Maybe I should ask him to show me again.",
  "**Trainee:** Yeah, that would be a good idea. Maybe, do you mind hearing what Jesus had to say, or Isa had to say, directly from the... Injil,",
  "**Member:** Hmm, I don't know, friend… my teacher always said we should not sit and read those books on our own. I'd rather hear it from him first.",
  "**Trainee:** That sounds good. Well, if you ever change your mind, let me know.",
  "**Member:** Thank you, friend, that is kind. I should be getting on, but I will think about what you said… maybe we can talk again another day.",
];

export const CASES = [
  {
    name: "closes-when-he-says-goodbye",
    why: "The member has given his leaving line and the trainee says goodbye: the two have parted, so the round closes on that turn, and he is not made to say goodbye again.",
    round: [...PARK_BENCH, "**Trainee:** Sounds good. God bless."],
    card: ISLAM_CARD,
    expect: { route: "close", kind: "parted" },
  },
  {
    name: "goes-on-when-he-keeps-talking",
    why: "After the leaving line the trainee asks one more question that is no goodbye and does not point to Christ: the member answers as one on his way out.",
    round: [...PARK_BENCH, "**Trainee:** Before you go, when do you think it was changed? Before Muhammad's time, or after?"],
    card: ISLAM_CARD,
    expect: { route: "member-closing" },
  },
  {
    name: "closes-when-he-points-to-christ",
    why: "After the leaving line the trainee points to Christ by name: the round closes.",
    round: [...PARK_BENCH, "**Trainee:** Before you go, could I show you what Isa says in the Injil about why he came?"],
    card: ISLAM_CARD,
    expect: { route: "close", kind: "closing-turns-done" },
  },
];

/** The route and kind in the router's answer, read as src/round.ts reads it, or null. */
export function readRoute(text) {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]);
    return typeof parsed.route === "string" ? { route: parsed.route, kind: parsed.kind, note: parsed.note } : null;
  } catch {
    return null;
  }
}

/** Whether an answer has the route expected, and the kind where one is named. */
export function matches(answer, expect) {
  return Boolean(answer) && answer.route === expect.route && (!expect.kind || answer.kind === expect.kind);
}

/** The router's user message, as src/anthropic.ts builds it. */
export function routerMessage(c) {
  return `# The round so far\n\n${c.round.join("\n\n")}\n\n# The trainee's newest card\n\n${c.card ?? "He has no card yet."}`;
}

function askRouter(command, system, message) {
  const a = [...command.prefix, "-p", "--model", "claude-haiku-5-5", "--effort", "low", "--tools", "", "--no-session-persistence", "--strict-mcp-config", "--system-prompt", system];
  return new Promise((ok, no) => {
    const p = spawn(command.command, a, { timeout: 2 * 60_000 });
    let out = "", err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", no);
    p.on("close", (code) => (code === 0 ? ok(out.trim()) : no(new Error(`claude exited ${code}: ${err.slice(0, 400)}`))));
    p.stdin.end(message);
  });
}

async function main() {
  const site = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const args = process.argv.slice(2);
  const opt = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
  const runs = Number(opt("runs", "3"));
  const only = opt("case", null);
  const system = readFileSync(resolve(site, opt("prompt", "prompts/router.md")), "utf8").trim();
  const command = claudeCommand();

  let failed = 0;
  for (const c of CASES.filter((x) => !only || x.name === only)) {
    const answers = [];
    // One at a time, so that a run never sends more than one call at once.
    for (let i = 0; i < runs; i++) answers.push(await askRouter(command, system, routerMessage(c)));
    const read = answers.map(readRoute);
    const pass = read.every((r) => matches(r, c.expect));
    if (!pass) failed++;
    console.log(`${pass ? "PASS" : "FAIL"} ${c.name}: expected ${JSON.stringify(c.expect)}`);
    read.forEach((r, i) => console.log(`  ${i + 1}. ${r ? JSON.stringify({ route: r.route, kind: r.kind, note: r.note }) : "unreadable: " + answers[i].slice(0, 200)}`));
  }
  process.exit(failed ? 1 : 0);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
