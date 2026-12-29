import { spawn } from "node:child_process";
import { appendFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { PRACTICE_START, newPracticeSession, takeTurn } from "../src/engine";
import { makeBridgeModels } from "../src/anthropic";
import { coachFor } from "../src/coach";
import { coachSaid } from "../src/coach-name.mjs";
import { costMicros } from "../src/pricing";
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
// called no difference; then the one that speaks sooner is preferred. The coach bridge gives today's member the earlier talk
// turn by turn, as the live site sends it; the versions get theirs as one text.

// Today's member and the versions are asked of the coach of practice as the repo's own setting has it, not the one the
// tests pin, or of the one named for this run (REPLAY_COACH). A name that can't be asked stops the run here.
vi.unmock("../coach.json");
const COACH = coachFor("practice", process.env.REPLAY_COACH || undefined);
process.stdout.write(`Coach: ${coachSaid(COACH)}\n`);
// The blind reader is no coach, and stays as he was whoever the coach is.
const READER_MODEL = "claude-sonnet-5-5";
const SIGNED_IN = Boolean(process.env.CLAUDE_CODE_OAUTH_TOKEN) && process.env.MEMBER_TRIAL === "1";
const CAP_USD = Number(process.env.MEMBER_TRIAL_CAP_USD || 0.5);
// The first try answers the first two moments, and the whole goes on from the third, so that nothing is paid for twice.
const FROM = Number(process.env.MEMBER_TRIAL_FROM || 0);
const UNTIL = Number(process.env.MEMBER_TRIAL_UNTIL || MOMENTS.length);
const TIMES = 3;
// The most one moment may cost, its cache writes and its reading included: none is begun with less than that left.
const DEAREST_MOMENT_USD = 0.3;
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
  const result = await takeTurn(session, last, makeBridgeModels(BRIDGE, `trial-${moment.id}-${k}-${Date.now()}`, moment.group, (_r, model, usage) => { micros += costMicros(model, usage); }, "practice", undefined, COACH, undefined, topic.more),
    say);
  const ready = (await steps()).slice(before).find((s) => s.kind === "ready")?.at ?? times.first;
  return { line: memberWords(result.reply), move: result.round ?? "", first: times.first - ready, whole: times.end - ready, usd: micros / 1e6, again: [] };
}

describe.skipIf(!SIGNED_IN)("the member trial", () => {
  it("has today's member and the three versions answer the same hard moments", async () => {
    const claude = claudeCommand();
    // An empty Claude config folder, so that the test writes nothing into the developer's own. It signs in by the token.
    const config = mkdtempSync(join(tmpdir(), "claude-config-"));
    const bridge = spawn(process.execPath, [join(SITE, "local", "coach-bridge.mjs")], { cwd: SITE, env: { ...process.env, COACH_BRIDGE_PORT: String(PORT), CLAUDE_CONFIG_DIR: config }, stdio: "ignore" });
    bridge.on("exit", () => rmSync(config, { recursive: true, force: true }));
    const said = [], failed = [];
    let spent = 0, moments = 0;
    try {
      for (let i = 0; i < 120 && !(await fetch(BRIDGE + "/").catch(() => null))?.ok; i++) await new Promise((r) => setTimeout(r, 500));
      if (!(await fetch(BRIDGE + "/").catch(() => null))?.ok) throw new Error("The coach bridge did not start, so there would be nothing to compare with.");
      for (const moment of inTurn(MOMENTS).slice(FROM, UNTIL)) {
        if (spent + DEAREST_MOMENT_USD > CAP_USD) break;
        moments++;
        const g = given(moment);
        const asking = (system, prompt) => ask(claude, { system, prompt, model: COACH.model, effort: COACH.effort, thinking: COACH.thinking });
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
          (async () => { for (let k = 0; k < TIMES; k++) await keep("today", k, () => today(moment, k, g.topic, moment.member)); })(),
          ...VERSIONS.map(async (v) => { for (let k = 0; k < TIMES; k++) await keep(v, k, () => sayLine(v, g, asking)); }),
        ]);
        spent += here.reduce((n, s) => n + s.usd, 0);
        if (!here.some((s) => s.version === "today")) { failed.push(`${moment.id}: no line of today's member, so the trial stopped`); break; }
        const mixed = shuffled(here, moment.id);
        try {
          const read = await ask(claude, { system: "You judge lines of a practice talk by the rules you are given, strictly and evenly. You answer only in the form asked for.",
            prompt: judgePrompt(moment, g.topicName, g.recorded, mixed.map((s) => s.line)), model: READER_MODEL, effort: "medium", schema: JUDGE_SCHEMA });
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
    const md = ["## The member trial", "", `Coach asked for: \`${coachSaid(COACH)}\`.`, "", `${moments} moments, each answered ${TIMES} times by each. $${spent.toFixed(2)} of a $${CAP_USD.toFixed(2)} cap.`, "",
      "| Version | Held | Broke no rule | Gave a real answer where he has one | Breaches | Code found | First word, median and slowest | Line whole | Asked again | Stock line | Cost |", "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
      ...tally(said, RULES).map((t) => `| ${t.version} | ${of(t.held, t.read)} | ${of(t.kept, t.read)} | ${of(t.answeredRow, t.withRow)} | ${RULES.map((r) => `${r} ${t.broke[r]}`).join(", ")} | ${of(t.byCode, t.lines)} | ${(t.first / 1000).toFixed(1)} s, ${(t.slowest / 1000).toFixed(1)} s | ${(t.whole / 1000).toFixed(1)} s | ${t.again} | ${t.stock} | $${t.usd.toFixed(2)} |`),
      "", ...failed.map((f) => `- Failed: ${f}`), ""].join("\n");
    process.stdout.write(md + "\n");
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n");
    expect(said.filter((s) => s.verdict && s.version === "today").length, failed.join("; ")).toBeGreaterThan(0);
  }, 5_400_000);
});
