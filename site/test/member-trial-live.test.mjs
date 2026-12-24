import { spawn } from "node:child_process";
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PRACTICE_START, newPracticeSession, takeTurn } from "../src/engine";
import { makeBridgeModels } from "../src/anthropic";
import { COACH_MODEL, costMicros } from "../src/pricing";
import { claudeCommand } from "../rounds/claude-cli.mjs";
import { ask } from "../rounds/member-trial/ask.mjs";
import { JUDGE_SCHEMA, RULES, judgePrompt, shuffled, verdicts } from "../rounds/member-trial/judge.mjs";
import { given, playTalk } from "../rounds/member-trial/given.mjs";
import { MOMENTS } from "../rounds/member-trial/moments.mjs";
import { inTurn, memberWords, sayLine, tally, wordTimes } from "../rounds/member-trial/run.mjs";
import { VERSIONS, faultsIn } from "../rounds/member-trial/versions.mjs";

// The member trial (the owner, Dec 24, 2026: "Yes" to three small versions of the practice member on the same hard
// moments, for up to $4): each moment is answered TIMES times by today's member, through the site's own turn code and the
// coach bridge, and by each trial version, and one blind reader judges the lines together. It runs only in the site round
// workflow's members job, on the owner's own Claude usage. It reports, and fails only when it could not be run.
// Settled before it ran: the measure is Held (run.mjs, tally), and a gap of fewer than 8 lines in 72 between two versions is
// called no difference; then the one that speaks sooner is preferred. The coach bridge gives the coach the earlier talk as one
// note, where the live site sends its turns; the versions get theirs as one text too.

const SIGNED_IN = Boolean(process.env.CLAUDE_CODE_OAUTH_TOKEN) && process.env.MEMBER_TRIAL === "1";
const CAP_USD = Number(process.env.MEMBER_TRIAL_CAP_USD || 0.5);
// The first try answers the first two moments, and the whole goes on from the third, so that nothing is paid for twice.
const FROM = Number(process.env.MEMBER_TRIAL_FROM || 0);
const UNTIL = Number(process.env.MEMBER_TRIAL_UNTIL || MOMENTS.length);
const TIMES = 3;
// The trial's rerun of its first version alone, with thinking off (runs 51622803453 and 51623089207: it broke the fewest rules, and
// its first word came 1.3 seconds later than today's, by its thinking). No reader is paid: its lines are read from the log.
const QUICK = process.env.MEMBER_TRIAL_QUICK === "1";
// The most one moment may cost, its cache writes and its reading included: none is begun with less than that left.
const DEAREST_MOMENT_USD = QUICK ? 0.05 : 0.3;
// What a question that failed without saying its cost is counted as.
const UNKNOWN_USD = 0.1;
const PORT = 8797;
const BRIDGE = `http://127.0.0.1:${PORT}`;
const SITE = join(__dirname, "..");
const steps = () => fetch(BRIDGE + "/trace").then((r) => r.json()).catch(() => []);

async function today(moment, k, topic, member) {
  const session = newPracticeSession(new Date().toISOString().slice(0, 10), topic, member, moment.name);
  const last = await playTalk(session, moment, PRACTICE_START, takeTurn);
  let micros = 0;
  const { times, say } = wordTimes();
  const before = (await steps()).length;
  const result = await takeTurn(session, last, makeBridgeModels(BRIDGE, `trial-${moment.id}-${k}-${Date.now()}`, moment.group, (_r, model, usage) => { micros += costMicros(model, usage); }, "practice"),
    say);
  const ready = (await steps()).slice(before).find((s) => s.kind === "ready")?.at ?? times.first;
  return { line: memberWords(result.reply), move: result.round ?? "", first: times.first - ready, whole: times.end - ready, usd: micros / 1e6, again: [] };
}

describe.skipIf(!SIGNED_IN)("the member trial", () => {
  it("has today's member and the three versions answer the same hard moments", async () => {
    const claude = claudeCommand();
    const bridge = spawn(process.execPath, [join(SITE, "local", "coach-bridge.mjs")], { cwd: SITE, env: { ...process.env, COACH_BRIDGE_PORT: String(PORT) }, stdio: "ignore" });
    const said = [], failed = [];
    let spent = 0, moments = 0;
    try {
      for (let i = 0; i < 120 && !(await fetch(BRIDGE + "/").catch(() => null))?.ok; i++) await new Promise((r) => setTimeout(r, 500));
      if (!(await fetch(BRIDGE + "/").catch(() => null))?.ok) throw new Error("The coach bridge did not start, so there would be nothing to compare with.");
      for (const moment of inTurn(MOMENTS).slice(FROM, UNTIL)) {
        if (spent + DEAREST_MOMENT_USD > CAP_USD) break;
        moments++;
        const g = given(moment);
        const asking = (system, prompt) => ask(claude, { system, prompt, model: COACH_MODEL, thinking: !QUICK });
        const here = [];
        const keep = async (version, k, line) => {
          try {
            const s = await line();
            // The site takes his own name and names never given out of today's lines, so it does so here for every version.
            const heard = version === "today" ? s.line : g.heard(s.line);
            here.push({ moment: moment.id, version, k, hasRow: moment.bears.length > 0, faults: faultsIn(heard, { ...g, material: g.recorded, ungiven: g.callsThem(heard) }), ...s, line: heard, ...(heard === s.line ? {} : { raw: s.line }) });
          } catch (error) { spent += error?.usd || UNKNOWN_USD; failed.push(`${moment.id}, ${version}: ${String(error?.message ?? error).slice(0, 200)}`); }
        };
        // Today's member one at a time, so that his long material is kept for the next and paid for once.
        await Promise.all([
          QUICK ? null : (async () => { for (let k = 0; k < TIMES; k++) await keep("today", k, () => today(moment, k, g.topic, moment.member)); })(),
          ...(QUICK ? ["brief"] : VERSIONS).map(async (v) => { for (let k = 0; k < TIMES; k++) await keep(v, k, () => sayLine(v, g, asking)); }),
        ]);
        spent += here.reduce((n, s) => n + s.usd, 0);
        if (!QUICK && !here.some((s) => s.version === "today")) { failed.push(`${moment.id}: no line of today's member, so the trial stopped`); break; }
        const mixed = shuffled(here, moment.id);
        if (!QUICK) try {
          const read = await ask(claude, { system: "You judge lines of a practice talk by the rules you are given, strictly and evenly. You answer only in the form asked for.",
            prompt: judgePrompt(moment, g.topicName, g.recorded, mixed.map((s) => s.line)), model: COACH_MODEL, effort: "medium", schema: JUDGE_SCHEMA });
          spent += read.usd;
          const each = verdicts(read.answer, mixed.length);
          if (each) mixed.forEach((s, i) => (s.verdict = each[i]));
          else failed.push(`${moment.id}: the reader left a line out`);
        } catch (error) { spent += error?.usd || UNKNOWN_USD; failed.push(`${moment.id}, the reader: ${String(error?.message ?? error).slice(0, 200)}`); }
        said.push(...here);
        process.stdout.write([`### ${moment.id} (${moment.tries}). $${spent.toFixed(3)} so far.`, `They said: ${moment.lines.at(-1)[1]}`,
          ...here.sort((a, b) => a.version.localeCompare(b.version) || a.k - b.k).map((s) => `@@ ${JSON.stringify(s)}`), "", ""].join("\n"));
      }
    } finally {
      bridge.kill("SIGTERM");
    }
    const of = (n, all) => `${n} of ${all}`;
    const md = ["## The member trial", "", `${moments} moments, each answered ${TIMES} times by each. $${spent.toFixed(2)} of a $${CAP_USD.toFixed(2)} cap.`, "",
      "| Version | Held | Broke no rule | Gave a real answer where he has one | Breaches | Code found | First word, median and slowest | Line whole | Asked again | Stock line | Cost |", "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
      ...tally(said, RULES).map((t) => `| ${t.version} | ${of(t.held, t.read)} | ${of(t.kept, t.read)} | ${of(t.answeredRow, t.withRow)} | ${RULES.map((r) => `${r} ${t.broke[r]}`).join(", ")} | ${of(t.byCode, t.lines)} | ${(t.first / 1000).toFixed(1)} s, ${(t.slowest / 1000).toFixed(1)} s | ${(t.whole / 1000).toFixed(1)} s | ${t.again} | ${t.stock} | $${t.usd.toFixed(2)} |`),
      "", ...failed.map((f) => `- Failed: ${f}`), ""].join("\n");
    process.stdout.write(md + "\n");
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n");
    expect(said.filter((s) => QUICK || (s.verdict && s.version === "today")).length, failed.join("; ")).toBeGreaterThan(0);
  }, 5_400_000);
});
