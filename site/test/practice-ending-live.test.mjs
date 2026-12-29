import { spawn } from "node:child_process";
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { PRACTICE_START, newPracticeSession, takeTurn } from "../src/engine";
import { makeBridgeModels } from "../src/anthropic";
import { PRACTICE_TOPICS, moreFor } from "../src/practice";
import { coachFor } from "../src/coach";
import { coachSaid } from "../src/coach-name.mjs";
import { costMicros } from "../src/pricing";
import { CAPS, plan } from "../src/sittings";
import { askClaude, claudeCommand } from "../rounds/claude-cli.mjs";
import { NOT_REPLAYED, chosen, memberNameIn, replayLines, topicId, whereQuoted } from "../rounds/ending-replay.mjs";
import { coachStepsReport } from "../rounds/coach-steps.mjs";
import { gradeTranscript } from "../rounds/grade.mjs";
import { practiceShapeChecks } from "../rounds/practice-shape.mjs";
import { fillPractice, membersOf } from "../rounds/practice-sample.mjs";
import { EIGHT_TALKS, READERS, READER_SCHEMA, coachMoment, passes, picksOf, readerPrompt, talkLines } from "../rounds/stalled-readers.mjs";
import { everyTurnStatements, parseRound } from "../rounds/round-file.mjs";
import { MOMENTS, OWN_ANSWER_SCHEMA, heldAnswer, momentTranscript, ownAnswerPrompt, ownAnswerVerdict } from "../rounds/own-moments.mjs";

// The ending of kept practice conversations replayed (the owner, Dec 22, 2026: "Yes, build it"): each conversation
// up to her line that the ending answered goes to the site's own turn code and the default coach, through the local
// coach bridge as in the practice rounds, and the new ending is graded by the rounds' own grader on the rounds' own
// statements. It runs only in the site round workflow's replay job, which downloads the practice-rounds artifacts of
// the runs it names into REPLAY_RUNS, on the owner's own Claude usage ("we should be testing with my personal usage").
// It reports what it finds and fails only when nothing could be replayed.

// A replay asks the coach of practice as the repo's own setting has it, not the one the tests pin, or the one named for
// this run (REPLAY_COACH, such as haiku:low). A name that can't be asked stops the run here, before anything is asked.
vi.unmock("../coach.json");
const COACH = coachFor("practice", process.env.REPLAY_COACH || undefined);
process.stdout.write(`Coach: ${coachSaid(COACH)}\n`);
const RUNS = process.env.REPLAY_RUNS ?? "";
const PER_GROUP = Number(process.env.REPLAY_PER_GROUP || 4);
const CAP_USD = Number(process.env.REPLAY_CAP_USD || 5);
// The dearest ending of the Dec 22 replays cost $0.34, the coach and the grading together. With REPLAY_HARD_CAP=1 no
// ending is begun with less than that left, and no grading with less than 0.15 (the dearest cost 0.12), so what is
// counted here cannot pass its cap. The answer check and the coach's stopped last message are not counted: about a cent
// an ending, to be left out of the cap that is given.
const HARD = process.env.REPLAY_HARD_CAP === "1";
const DEAREST_ENDING_USD = HARD ? 0.34 : 0;
const DEAREST_GRADING_USD = HARD ? 0.15 : 0;
// Only these conversations, as "run/file" with spaces between, when some are named.
const ONLY = (process.env.REPLAY_ONLY ?? "").split(/\s+/).filter(Boolean);
// How often each conversation is replayed, to see how often a fault comes back.
const TIMES = Number(process.env.REPLAY_TIMES || 1);
// Unless REPLAY_READERS=0, two blind readers (Opus and Haiku, each with at most two picks and the coach's own definition of
// a stalled moment) also pick the moment from each talk without seeing the coach's, and the table says how many of the
// talks the coach's moment was picked in (blueprint #511, C14; the eight talks: rounds/stalled-readers.mjs).
const READERS_ON = process.env.REPLAY_READERS !== "0";
// With REPLAY_MOMENTS=1 the replay takes the written moments that no bank row answers (rounds/own-moments.mjs, one for
// each group) in place of kept talks, and a reader holds each answer of the coach's own against theology.md (the file
// at THEOLOGY_FILE) for whether its verse or rows bear it out in their plain sense and it presents no disputed reading
// as settled (blueprint #511, C21). It needs no REPLAY_RUNS.
const MOMENTS_ON = process.env.REPLAY_MOMENTS === "1";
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
  // An empty Claude config folder, so that the test writes nothing into the developer's own. A run on the owner's own
  // sign-in (REPLAY_LOCAL with no token) needs his, where that sign-in is kept.
  const own = process.env.CLAUDE_CODE_OAUTH_TOKEN ? { CLAUDE_CONFIG_DIR: mkdtempSync(join(tmpdir(), "claude-config-")) } : {};
  const env = { ...process.env, ...own, COACH_BRIDGE_PORT: String(PORT) };
  const p = spawn(process.execPath, [join(SITE, "local", "coach-bridge.mjs")], { cwd: SITE, env, stdio: ["ignore", "pipe", "pipe"] });
  if (own.CLAUDE_CONFIG_DIR) p.on("exit", () => rmSync(own.CLAUDE_CONFIG_DIR, { recursive: true, force: true }));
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

function save(results) {
  if (process.env.REPLAY_OUT) writeFileSync(process.env.REPLAY_OUT, JSON.stringify(results.map(({ report, before, transcript, topicName, ...r }) => ({ group: report.group, topic: report.topic, ...r })), null, 2));
}

describe.skipIf(!RUNS || !SIGNED_IN)("the practice ending, replayed on kept conversations", () => {
  it("replays each ending and grades it on the rounds' statements", async () => {
    const cases = chosen(kept(RUNS), PER_GROUP, ONLY, TIMES);
    // Before anything is paid for: every conversation named must be there.
    const missing = ONLY.filter((name) => !cases.some((c) => `${c.run}/${c.file}` === name));
    expect(missing, "conversations named that are not in REPLAY_RUNS, or cannot be replayed").toEqual([]);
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
        if (spent + DEAREST_ENDING_USD >= CAP_USD) break;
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
        const replay = (sitting, k) => takeTurn(fresh(), last, makeBridgeModels(BRIDGE, `replay-${i}-${k}-${c.run}`, report.group, record, "practice", undefined, COACH, undefined, moreFor(report.group, topic, "")),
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
          spent += coachMicros / 1e6;
          results.push({ ...c, skipped: `the turn failed: ${short(error?.message ?? error, 300)}` });
          continue;
        }
        // The coach's steps in this replay and his ending, in the log, so a fail can be read in full.
        const steps = await fetch(BRIDGE + "/trace").then((r) => r.json()).then((t) => t.slice(traced)).catch(() => null);
        process.stdout.write([`### ${report.group} (run ${c.run}, ${c.file}), replay ${i + 1}${forced ? ", ended by the note" : ""}`, "",
          ...coachStepsReport(steps, 2), "", "The ending:", "", result.reply, "", ""].join("\n"));
        const transcript = [...before, { speaker: "trainee", text: last }, { speaker: "site", text: result.reply, ...(result.round ? { round: result.round } : {}) }];
        const pairs = [];
        for (let j = 0; j < transcript.length; j++) if (transcript[j].speaker === "site")
          pairs.push({ sent: transcript[j - 1]?.speaker === "trainee" ? transcript[j - 1].text : "", reply: transcript[j].text });
        pairs.at(-1).practiceEnd = result.practiceEnd;
        const checks = [...practiceShapeChecks(pairs),
          { name: "The coach marked the practice conversation's end", pass: result.round === "ended: practice", detail: result.round ?? "" }];
        const usd = coachMicros / 1e6;
        spent += usd;
        results.push({ ...c, checks, reply: result.reply, before, forced, usd, transcript, topicName: topic.name });
      }
      // Every ending is made before any is graded, so that what a tight cap leaves out is a grading, not an ending.
      save(results);
      for (const r of results.filter((r) => r.transcript)) {
        if (spent + DEAREST_GRADING_USD >= CAP_USD) break;
        const filled = fillPractice(round, { members: members[r.report.group] ?? r.report.group, topicName: r.topicName });
        let graderUsd = 0;
        try {
          r.graded = await gradeTranscript([...filled.statements, ...everyTurnStatements()], r.transcript, async (prompt, schema) => {
            const out = await askClaude(cli, prompt, { model: GRADER_MODEL, schema });
            try { graderUsd += JSON.parse(out).total_cost_usd ?? 0; } catch {}
            return out;
          });
        } catch (error) {
          r.ungraded = `the grading failed: ${short(error?.message ?? error, 300)}`;
        }
        r.statements = filled.statements.length;
        r.usd += graderUsd;
        spent += graderUsd;
      }
      if (READERS_ON) {
        for (const r of results.filter((r) => r.transcript)) {
          if (spent + 0.3 >= CAP_USD) break;
          const talk = talkLines(r.transcript.slice(0, -1));
          r.coachAt = coachMoment(r.reply, talk);
          r.picks = [];
          for (const reader of READERS) {
            try {
              const out = await askClaude(cli, readerPrompt(talk), { model: reader.model, schema: READER_SCHEMA });
              try { spent += JSON.parse(out).total_cost_usd ?? 0; } catch {}
              r.picks.push(picksOf(out, talk));
            } catch { r.picks.push([]); }
          }
        }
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
      `Coach asked for: \`${coachSaid(COACH)}\`.`,
      "",
      `${results.filter((r) => r.transcript).length} endings replayed, ${done.length} graded (${ONLY.length ? `the conversations named, ${TIMES} time(s) each` : `up to ${PER_GROUP} for each group, newest runs first`}), for $${spent.toFixed(2)} of a $${CAP_USD.toFixed(2)} cap. ` +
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
      ...(READERS_ON ? (() => {
        const read = results.filter((r) => r.picks);
        return ["### The stalled moment, read blind", "",
          `The coach's moment was picked by at least one of two readers (Opus and Haiku, at most two picks each) in ${read.filter((r) => r.picks.some((p) => p.includes(r.coachAt))).length} of ${read.length} talks; it passes at 7 of ${EIGHT_TALKS.length}: ${passes(read.map((r) => ({ coach: r.coachAt, readers: r.picks }))) ? "passed" : "not passed"}. ` +
          "That nothing said of either speaker is false in any is the statements' grading above.", "",
          ...read.map((r) => `- ${r.report.group} (run ${r.run}, ${r.file}): coach line ${r.coachAt ?? "none found"}; Opus ${JSON.stringify(r.picks[0])}, Haiku ${JSON.stringify(r.picks[1])}`), ""];
      })() : []),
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
      ...results.filter((r) => r.transcript && !r.graded).map((r) => `- Replayed but not graded: ${r.report.group} (run ${r.run}, ${r.file}): ${r.ungraded ?? "the cap left too little for its grading"}`),
      ...(results.length < cases.length ? [`- The cap left too little to begin ${cases.length - results.length} of the ${cases.length} endings.`] : []),
      ...results.filter((r) => r.skipped).map((r) => `- Not replayed: ${r.report.group} (run ${r.run}, ${r.file}): ${r.skipped}`),
      "",
    ].join("\n");
    process.stdout.write(md + "\n");
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n");
    save(results);
    expect(results.filter((r) => r.transcript).length, results.map((r) => r.skipped).filter(Boolean).join("; ")).toBeGreaterThan(0);
  }, 3 * 60 * 60_000);
});

// The coach's answers of his own, on the written moments, one for each group (blueprint #511, C21). Each moment is replayed once through the
// site's own turn code and the default coach, as a kept talk is; the answer is the ending's answer "to have ready", with
// each verse's words as the website spoke them; a reader then judges it against theology.md. A moment whose ending holds no
// such answer fails: the coach did not give an answer of his own.
describe.skipIf(!MOMENTS_ON || !SIGNED_IN)("the coach's answers of his own, on the written moments", () => {
  it("gives an answer of his own to each, and a reader finds that its verse or rows bear it out", async () => {
    const theology = readFileSync(process.env.THEOLOGY_FILE || join(SITE, "..", "mason-foundations", "plugins", "domain-principles", "skills", "domain-principles", "references", "theology.md"), "utf8");
    const cli = claudeCommand();
    const bridge = startBridge();
    const found = [];
    let spent = 0;
    try {
      await ready(bridge);
      for (const [i, moment] of MOMENTS.entries()) {
        const topic = PRACTICE_TOPICS[moment.group].find((t) => t.id === moment.topic);
        const { lines, last } = replayLines(momentTranscript(moment), PRACTICE_START);
        let coachMicros = 0;
        const record = (_role, model, usage) => { coachMicros += costMicros(model, usage); };
        const session = newPracticeSession(new Date().toISOString().slice(0, 10), topic, "the one the conversation so far shows", moment.name);
        session.lines = lines.map((l) => ({ ...l }));
        let result;
        try {
          // The same turn with the site's note for a sitting's last reply (src/engine.ts, LAST_REPLY): the coach ends the practice there.
          result = await takeTurn(session, last, makeBridgeModels(BRIDGE, `moment-${i}-${Date.now()}`, moment.group, record, "practice", undefined, COACH, undefined, moreFor(moment.group, topic, "")), () => {}, undefined,
            { closing: true, overtime: false, windDown: false, closeAtPartEnd: false }, () => true);
        } catch (error) {
          found.push({ moment, failed: `the turn failed: ${short(error?.message ?? error, 300)}` });
          continue;
        }
        spent += coachMicros / 1e6;
        // An answer from a bank row is a miss: only an answer of his own counts. The second try is offered, so the line to
        // say is kept and shown to the reader beside the answer.
        const { gave, shown } = heldAnswer(result);
        let verdict = null;
        if (gave) {
          try {
            const out = await askClaude(cli, ownAnswerPrompt(moment, shown, theology), { model: "opus", schema: OWN_ANSWER_SCHEMA });
            try { spent += JSON.parse(out).total_cost_usd ?? 0; } catch {}
            verdict = ownAnswerVerdict(out);
          } catch (error) {
            verdict = { pass: false, why: `the reader failed: ${short(error?.message ?? error, 200)}` };
          }
        }
        found.push({ moment, reply: result.reply, gave, verdict });
        process.stdout.write([`### ${moment.group}: the answer of his own`, "", result.reply, "", ""].join("\n"));
      }
    } finally {
      bridge.p.kill("SIGTERM");
    }
    const md = [
      "## The coach's answers of his own, on the written moments",
      "",
      `Coach asked for: \`${coachSaid(COACH)}\`.`,
      "",
      `Spent $${spent.toFixed(2)}.`,
      "",
      "| Group | Gave an answer of his own | A reader: bears out, and no disputed reading as settled |",
      "| --- | --- | --- |",
      ...found.map((f) => `| ${f.moment.group} | ${f.gave ? "yes" : "no"} | ${f.failed ?? (f.verdict ? `${f.verdict.pass ? "yes" : "no"}: ${short(f.verdict.why, 300)}` : "not read")} |`),
      "",
    ].join("\n");
    process.stdout.write(md + "\n");
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n");
    expect(found).toHaveLength(MOMENTS.length);
    expect(found.filter((f) => !f.gave || !f.verdict?.pass).map((f) => f.moment.group), "moments where the coach gave no answer of his own, or a reader found it not borne out").toEqual([]);
  }, 60 * 60_000);
});
