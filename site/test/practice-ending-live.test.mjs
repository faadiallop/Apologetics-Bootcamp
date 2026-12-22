import { spawn } from "node:child_process";
import { appendFileSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PRACTICE_START, newPracticeSession, takeTurn } from "../src/engine";
import { makeBridgeModels } from "../src/anthropic";
import { PRACTICE_TOPICS } from "../src/practice";
import { costMicros } from "../src/pricing";
import { CAPS, plan } from "../src/sittings";
import { askClaude, claudeCommand } from "../rounds/claude-cli.mjs";
import { NOT_REPLAYED, chosen, memberNameIn, replayLines, topicId, whereQuoted } from "../rounds/ending-replay.mjs";
import { coachStepsReport } from "../rounds/coach-steps.mjs";
import { gradeTranscript } from "../rounds/grade.mjs";
import { practiceShapeChecks } from "../rounds/practice-shape.mjs";
import { fillPractice, membersOf } from "../rounds/practice-sample.mjs";
import { everyTurnStatements, parseRound } from "../rounds/round-file.mjs";

// The ending of kept practice conversations replayed (the owner, Dec 22, 2026: "Yes, build it"): each conversation
// up to her line that the ending answered goes to the site's own turn code and the default coach, through the local
// coach bridge as in the practice rounds, and the new ending is graded by the rounds' own grader on the rounds' own
// statements. It runs only in the site round workflow's replay job, which downloads the practice-rounds artifacts of
// the runs it names into REPLAY_RUNS, on the owner's own Claude usage ("we should be testing with my personal usage").
// It reports what it finds and fails only when nothing could be replayed.

const RUNS = process.env.REPLAY_RUNS ?? "";
const PER_GROUP = Number(process.env.REPLAY_PER_GROUP || 4);
const CAP_USD = Number(process.env.REPLAY_CAP_USD || 5);
// The dearest ending of the Dec 22 replays cost $0.34 with its grading: with REPLAY_HARD_CAP=1 none is begun that
// could take the run past its cap.
const DEAREST_USD = process.env.REPLAY_HARD_CAP === "1" ? 0.34 : 0;
// Only these conversations, as "run/file" with spaces between, when some are named.
const ONLY = (process.env.REPLAY_ONLY ?? "").split(/\s+/).filter(Boolean);
// How often each conversation is replayed, to see how often a fault comes back.
const TIMES = Number(process.env.REPLAY_TIMES || 1);
const GRADER_MODEL = process.env.GRADER_MODEL || "opus";
// Signed in by the token in CI, or, on the owner's own computer, by his own Claude Code sign-in (REPLAY_LOCAL=1).
const SIGNED_IN = Boolean(process.env.CLAUDE_CODE_OAUTH_TOKEN) || process.env.REPLAY_LOCAL === "1";
const PORT = 8799;
const BRIDGE = `http://127.0.0.1:${PORT}`;
const SITE = join(__dirname, "..");

function kept(dir) {
  const found = [];
  for (const run of readdirSync(dir)) {
    if (!/^\d+$/.test(run)) continue;
    for (const file of readdirSync(join(dir, run)).filter((f) => f.endsWith(".json"))) {
      try { found.push({ run: Number(run), file, report: JSON.parse(readFileSync(join(dir, run, file), "utf8")) }); } catch {}
    }
  }
  return found;
}

function startBridge() {
  const env = { ...process.env, COACH_BRIDGE_PORT: String(PORT) };
  const p = spawn(process.execPath, [join(SITE, "local", "coach-bridge.mjs")], { cwd: SITE, env, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  p.stdout.on("data", (d) => (log = (log + d).slice(-4000)));
  p.stderr.on("data", (d) => (log = (log + d).slice(-4000)));
  return { p, log: () => log };
}

async function ready(bridge) {
  for (let i = 0; i < 120; i++) {
    if ((await fetch(BRIDGE + "/").catch(() => null))?.ok) return;
    if (bridge.p.exitCode !== null) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("The coach bridge did not start: " + bridge.log());
}

// The statement's number in practice-sample.md, or the every-turn statement's place after them.
const label = (i, n) => (i < n ? String(i + 1) : `Every turn ${i - n + 1}`);
const short = (text, n = 160) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, n);

describe.skipIf(!RUNS || !SIGNED_IN)("the practice ending, replayed on kept conversations", () => {
  it("replays each ending and grades it on the rounds' statements", async () => {
    const cases = chosen(kept(RUNS), PER_GROUP, ONLY, TIMES);
    // A cap of nothing shows the named conversations as they were kept, to read, and replays none: it costs nothing.
    if (CAP_USD === 0) {
      for (const c of cases) process.stdout.write([`### ${c.report.group} (run ${c.run}, ${c.file}): the conversation as kept`, "",
        ...c.report.transcript.map((l, j) => `${j + 1}. ${l.speaker.toUpperCase()}: ${l.text}`), "", ""].join("\n"));
      expect(cases.length).toBeGreaterThan(0);
      return;
    }
    const round = parseRound(readFileSync(join(SITE, "rounds", "practice-sample.md"), "utf8"));
    const members = membersOf(readFileSync(join(SITE, "public", "index.html"), "utf8"));
    const cli = claudeCommand();
    const bridge = startBridge();
    const results = [];
    let spent = 0;
    try {
      await ready(bridge);
      for (const [i, c] of cases.entries()) {
        if (spent + DEAREST_USD >= CAP_USD) break;
        const { report } = c;
        const topic = PRACTICE_TOPICS[report.group]?.find((t) => t.id === topicId(report.topic));
        if (!topic) { results.push({ ...c, skipped: `no topic ${topicId(report.topic)} for ${report.group}` }); continue; }
        const { lines, last, kept: before } = replayLines(report.transcript, PRACTICE_START);
        // The report keeps no record of the kind of member the site picked, so the coach is told to go on as the
        // conversation shows him.
        const today = new Date().toISOString().slice(0, 10);
        const fresh = () => {
          const session = newPracticeSession(today, topic, "the one the conversation so far shows", memberNameIn(report.transcript) || undefined);
          session.lines = lines.map((l) => ({ ...l }));
          return session;
        };
        // The site's notes for this point of the sitting, from the number of her lines; the cost so far is not kept.
        const turns = before.filter((l) => l.speaker === "trainee").length + 1;
        let coachMicros = 0;
        const record = (_role, model, usage) => { coachMicros += costMicros(model, usage); };
        const replay = (sitting, k) => takeTurn(fresh(), last, makeBridgeModels(BRIDGE, `replay-${i}-${k}-${c.run}`, report.group, record, "practice"),
          () => {}, undefined, sitting);
        let result, forced = false;
        const traced = await fetch(BRIDGE + "/trace").then((r) => r.json()).then((t) => t.length).catch(() => 0);
        try {
          result = await replay(plan({ turns, costMicros: 0, listenMs: 0, inProgress: true }, CAPS.practice), 0);
          // The member may go on talking where the kept conversation ended, as a real person may: the round's
          // trainee would have answered him. The same turn is then given once more with the site's note for a
          // sitting's last reply (src/engine.ts, LAST_REPLY), which has the coach end the practice there.
          if (result.round !== "ended: practice") {
            forced = true;
            result = await replay({ closing: true, overtime: false, windDown: false, closeAtPartEnd: false }, 1);
          }
        } catch (error) {
          results.push({ ...c, skipped: `the turn failed: ${short(error?.message ?? error, 300)}` });
          continue;
        }
        // The coach's steps in this replay and his ending, in the log, so a fail can be read in full.
        const steps = await fetch(BRIDGE + "/trace").then((r) => r.json()).then((t) => t.slice(traced)).catch(() => null);
        process.stdout.write([`### ${report.group} (run ${c.run}, ${c.file}), replay ${i + 1}${forced ? ", ended by the note" : ""}`, "",
          ...coachStepsReport(steps, 2), "", "The ending:", "", result.reply, "", ""].join("\n"));
        const transcript = [...before, { speaker: "trainee", text: last }, { speaker: "site", text: result.reply, ...(result.round ? { round: result.round } : {}) }];
        const filled = fillPractice(round, { members: members[report.group] ?? report.group, topicName: topic.name });
        let graderUsd = 0;
        const graded = await gradeTranscript([...filled.statements, ...everyTurnStatements()], transcript, async (prompt, schema) => {
          const out = await askClaude(cli, prompt, { model: GRADER_MODEL, schema });
          try { graderUsd += JSON.parse(out).total_cost_usd ?? 0; } catch {}
          return out;
        });
        const pairs = [];
        for (let j = 0; j < transcript.length; j++) if (transcript[j].speaker === "site")
          pairs.push({ sent: transcript[j - 1]?.speaker === "trainee" ? transcript[j - 1].text : "", reply: transcript[j].text });
        pairs.at(-1).practiceEnd = result.practiceEnd;
        const checks = [...practiceShapeChecks(pairs),
          { name: "The coach marked the practice conversation's end", pass: result.round === "ended: practice", detail: result.round ?? "" }];
        const usd = coachMicros / 1e6 + graderUsd;
        spent += usd;
        results.push({ ...c, statements: filled.statements.length, graded, checks, reply: result.reply, before, forced, usd });
      }
    } finally {
      bridge.p.kill("SIGTERM");
    }

    const done = results.filter((r) => r.graded);
    const n = round.statements.length;
    const groups = [...new Set(done.map((r) => r.report.group))].sort();
    const names = done[0]?.graded.map((_, i) => label(i, n)) ?? [];
    const judged = names.filter((l) => !NOT_REPLAYED.map(String).includes(l));
    const checkNames = done[0]?.checks.map((c) => c.name) ?? [];
    const cell = (rs, pass) => `${rs.filter(pass).length}/${rs.length}`;
    const md = [
      "## The practice ending, replayed",
      "",
      `${done.length} endings replayed (${ONLY.length ? `the conversations named, ${TIMES} time(s) each` : `up to ${PER_GROUP} for each group, newest runs first`}), for $${spent.toFixed(2)} of a $${CAP_USD.toFixed(2)} cap. ` +
        `Statements ${NOT_REPLAYED.join(", ")} are about turns the replay keeps as they were, so they are not counted. ` +
        "Statements 2 and 3 and the every-turn statements are graded on the whole conversation, so a fail there may come from a kept turn: each fail below says where the lines it quotes are. " +
        `In ${done.filter((r) => r.forced).length} of them the member went on talking where the kept conversation ended, so the same turn was given once more with the site's note for a sitting's last reply.`,
      "",
      `| Group | ${[...judged.map((l) => (/^\d/.test(l) ? `Statement ${l}` : l)), ...checkNames].join(" | ")} |`,
      `| --- | ${[...judged, ...checkNames].map(() => "---").join(" | ")} |`,
      ...[...groups, "all, ended by the coach himself", "all, ended by the note", "all"].map((g) => {
        const rs = done.filter((r) => g === "all" || r.report.group === g || (g === "all, ended by the note" && r.forced) ||
          (g === "all, ended by the coach himself" && !r.forced));
        return `| ${g} | ${[...judged.map((l) => cell(rs, (r) => r.graded[names.indexOf(l)]?.pass)), ...checkNames.map((name) => cell(rs, (r) => r.checks.find((c) => c.name === name)?.pass))].join(" | ")} |`;
      }),
      "",
      "### Every replay",
      "",
      ...done.map((r) => `- ${r.report.group} (run ${r.run}, ${r.file}): ended ${r.forced ? "by the note" : "by the coach himself"}; ` +
        `statement 7 ${r.graded[6]?.pass ? "passed" : "failed"}${r.graded.some((g, i) => !g.pass && judged.includes(label(i, n))) || r.checks.some((c) => !c.pass) ? "; see below" : ""}`),
      "",
      "### What failed",
      "",
      ...done.flatMap((r) => [
        ...r.graded.map((g, i) => ({ g, l: label(i, n) })).filter(({ g, l }) => !g.pass && judged.includes(l))
          .map(({ g, l }) => {
            const where = whereQuoted(g.why, r.reply, r.before);
            const at = where === "ending" ? "in the replayed ending" : where === "kept" ? "in a kept turn" : "quotes no line found";
            return `- ${r.report.group} (run ${r.run}, ${r.file}${r.forced ? ", ended by the note" : ""}), statement ${l} (${at}): ${short(g.why, 400)}`;
          }),
        ...r.checks.filter((c) => !c.pass).map((c) => `- ${r.report.group} (run ${r.run}, ${r.file}): ${c.name}: ${short(c.detail, 300)}`),
      ]),
      ...results.filter((r) => r.skipped).map((r) => `- Not replayed: ${r.report.group} (run ${r.run}, ${r.file}): ${r.skipped}`),
      "",
    ].join("\n");
    process.stdout.write(md + "\n");
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n");
    if (process.env.REPLAY_OUT) writeFileSync(process.env.REPLAY_OUT, JSON.stringify(results.map(({ report, before, ...r }) => ({ group: report.group, topic: report.topic, ...r })), null, 2));
    expect(done.length, results.map((r) => r.skipped).filter(Boolean).join("; ")).toBeGreaterThan(0);
  }, 3 * 60 * 60_000);
});
