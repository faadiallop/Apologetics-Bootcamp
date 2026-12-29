import { spawn, spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { LIVE, LOCAL, PRACTICE, TRAINING, site, turn } from "./coach-turn";

// Blueprint #391, C3: a coach named for one run, such as haiku:low:helps, answers on the owner's local copy, in the
// rounds and in the replays. The live site ignores the name.

const SITE = join(__dirname, "..");
const root = mkdtempSync(join(tmpdir(), "coach-commands-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const BAD = ["haiku", "gpt:low", "haiku:max", "haiku:helps:low", "claude-haiku-5-5:low", "sonnet:low:no-thinking"];

describe("C3: a coach named for one run, at the site's turn endpoint", () => {
  const named = { COACH_ENGINE: "claude-code", COACH: "haiku:high:no-thinking:helps" };

  it("C3: answers in training and in practice at a local address", async () => {
    for (const body of [TRAINING, PRACTICE]) {
      const done = await turn(site(named), LOCAL, body);
      expect(done.asked.map((a) => [a.model, a.effort, a.thinking])).toEqual([["claude-haiku-5-5", "high", false]]);
    }
  });

  it("C3: is ignored at a public address, a bad name too", async () => {
    for (const COACH of [named.COACH, "nonsense"]) {
      for (const body of [TRAINING, PRACTICE]) {
        const done = await turn(site({ ...named, COACH }), LIVE, body);
        expect(done.asked.length).toBeGreaterThan(0);
        for (const a of done.asked) expect(a.model).toBe("claude-sonnet-5-5");
      }
    }
  });

  it("C3: of any other form, or without thinking for a model that refuses that, stops the turn before anything is asked", async () => {
    for (const COACH of BAD) {
      const done = await turn(site({ ...named, COACH }), LOCAL, TRAINING);
      expect(done.status, COACH).toBe(503);
      expect(done.end.error, COACH).toContain(COACH === "sonnet:low:no-thinking" ? "refuses" : COACH);
      expect(done.asked, COACH).toEqual([]);
    }
  });
});

const SETTING = JSON.stringify({
  training: { model: "claude-sonnet-5-5", effort: "medium", thinking: true, helps: false },
  practice: { model: "claude-sonnet-5-5", effort: "high", thinking: true, helps: false },
});

/** A copy of the site's commands, with a setting of its own and a wrangler that only writes down what it is run with. */
function copy(name: string, stops = "process.exit(0)") {
  const dir = join(root, name);
  for (const part of ["local", "src", "rounds", "scripts", "schema.sql", "wrangler.jsonc"])
    cpSync(join(SITE, part), join(dir, part), { recursive: true, filter: (from) => !from.includes("node_modules") });
  writeFileSync(join(dir, "coach.json"), SETTING);
  const record = join(dir, "wrangler-args.jsonl");
  mkdirSync(join(dir, "node_modules", "wrangler", "bin"), { recursive: true });
  writeFileSync(join(dir, "node_modules", "wrangler", "bin", "wrangler.js"),
    `require("node:fs").appendFileSync(${JSON.stringify(record)}, JSON.stringify(process.argv.slice(2)) + "\\n");\n` +
    `if (process.argv[2] === "dev") ${stops};\n`);
  return { dir, ran: () => (existsSync(record) ? readFileSync(record, "utf8").trim().split("\n").map((l) => JSON.parse(l) as string[]) : []) };
}

describe("C3: npm run local starts the owner's copy (local/start.mjs)", () => {
  const start = (name: string, ...args: string[]) => {
    const site = copy(name);
    writeFileSync(join(site.dir, "local", "coach-bridge.mjs"), "setInterval(() => {}, 1000);\n");
    const done = spawnSync(process.execPath, [join(site.dir, "local", "start.mjs"), ...args], { cwd: site.dir, timeout: 15000, encoding: "utf8" });
    return { ...done, ran: site.ran() };
  };

  it("C3: gives the named coach to the site and says which it runs", () => {
    const done = start("start-named", "--coach", "haiku:low:helps");
    expect(done.status).toBe(0);
    expect(done.ran[0]).toContain("COACH:haiku:low:helps");
    expect(done.stdout).toContain("Coach: haiku:low:helps, in training and in practice");
  }, 20000);

  it("C3: with no name, gives the site none and says the setting's coaches", () => {
    const done = start("start-unnamed");
    expect(done.status).toBe(0);
    expect(done.ran[0]!.join(" ")).not.toContain("COACH:");
    expect(done.stdout).toContain("Coach: sonnet:medium in training, sonnet:high in practice");
  }, 20000);

  it("C3: a bad name, or none after --coach, stops it before anything starts", () => {
    for (const [i, args] of [["--coach", "sonnet:low:no-thinking"], ["--coach", "gpt:low"], ["--coach"]].entries()) {
      const done = start(`start-bad-${i}`, ...args);
      expect(done.status, args.join(" ")).toBe(2);
      expect(done.ran, args.join(" ")).toEqual([]);
    }
  }, 40000);
});

const freePort = () => new Promise<number>((resolve) => {
  const server = createServer();
  server.listen(0, "127.0.0.1", () => {
    const { port } = server.address() as { port: number };
    server.close(() => resolve(port));
  });
});

const run = (command: string, args: string[], options: { cwd: string; env?: NodeJS.ProcessEnv }) =>
  new Promise<{ status: number | null; out: string }>((resolve) => {
    const child = spawn(command, args, { ...options, timeout: 90_000 });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (status) => resolve({ status, out }));
  });

describe("C3: a round (rounds/run.mjs)", () => {
  // The stand-in wrangler's site stops at once, so the round ends there and gives its report.
  const round = async (name: string, ...args: string[]) => {
    const site = copy(name, "process.exit(1)");
    const done = await run(process.execPath, [join(site.dir, "rounds", "run.mjs"), "--port", String(await freePort()), ...args],
      { cwd: site.dir, env: { ...process.env, CLAUDE_BIN: process.execPath } });
    return { ...done, ran: site.ran() };
  };

  it("C3: gives the named coach to its copy of the site and says which it runs", async () => {
    const done = await round("round-named", "--coach", "haiku:low");
    expect(done.ran.find((a) => a[0] === "dev")).toContain("COACH:haiku:low");
    expect(done.out).toContain("Coach asked for: `haiku:low`");
  }, 120_000);

  it("C3: with no name, says the coach of the round's own mode, training or practice", async () => {
    const training = await round("round-training");
    expect(training.ran.find((a) => a[0] === "dev")!.join(" ")).not.toContain("COACH:");
    expect(training.out).toContain("Coach asked for: `sonnet:medium`");
    const practice = await round("round-practice", "--round", "rounds/practice-sample.md", "--group", "islam", "--topic", "any");
    expect(practice.out).toContain("Coach asked for: `sonnet:high`");
  }, 240_000);

  it("C3: a bad name stops it before anything starts", async () => {
    const done = await round("round-bad", "--coach", "haiku:loud");
    expect(done.status).toBe(2);
    expect(done.out).toContain("haiku:loud");
    expect(done.ran).toEqual([]);
  }, 60_000);
});

// The replays are run here as the site round's workflow runs them, with a stand-in for Claude Code that keeps what it
// was run with. Nothing is paid for.
function fakeClaude() {
  const dir = join(root, "claude-bin");
  mkdirSync(dir, { recursive: true });
  const calls = join(dir, "calls.jsonl");
  writeFileSync(join(dir, "fake.mjs"), `import { appendFileSync } from "node:fs";
const args = process.argv.slice(2);
for await (const chunk of process.stdin) void chunk;
appendFileSync(${JSON.stringify(calls)}, JSON.stringify(args) + "\\n");
const say = (m) => process.stdout.write(JSON.stringify(m) + "\\n");
if (args.includes("stream-json")) {
  say({ type: "system", subtype: "init", session_id: "s" });
  say({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "<member>So you say.</member>" } } });
  say({ type: "assistant", message: { content: [{ type: "text", text: "<member>So you say.</member>" }] } });
  say({ type: "result", session_id: "s", usage: { input_tokens: 1, output_tokens: 1 }, total_cost_usd: 0.001 });
} else say({ result: "none", total_cost_usd: 0 });
`);
  writeFileSync(join(dir, "claude"), `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(join(dir, "fake.mjs"))} "$@"\n`);
  chmodSync(join(dir, "claude"), 0o755);
  rmSync(calls, { force: true });
  return {
    env: { PATH: dir + delimiter + process.env.PATH, CLAUDE_BIN: join(dir, "claude"), CLAUDE_CONFIG_DIR: join(dir, "config") },
    // The coach's runs are those given his tools.
    asked: () => (existsSync(calls) ? readFileSync(calls, "utf8").trim().split("\n").map((l) => JSON.parse(l) as string[]) : []),
  };
}

const replay = (file: string, env: Record<string, string>) =>
  run(process.execPath, [join(SITE, "node_modules", "vitest", "vitest.mjs"), "run", file], {
    cwd: SITE,
    env: { ...process.env, REPLAY_RUNS: "", REPLAY_MOMENTS: "", MEMBER_TRIAL: "", GITHUB_STEP_SUMMARY: "", GITHUB_ACTIONS: "", ...env },
  });

const modelAndEffort = (args: string[]) => [args[args.indexOf("--model") + 1], args[args.indexOf("--effort") + 1]];

describe("C3: the replays", () => {
  const kept = () => {
    const runs = join(root, "runs");
    mkdirSync(join(runs, "1"), { recursive: true });
    writeFileSync(join(runs, "1", "islam.json"), JSON.stringify({ kind: "graded", group: "islam", topic: "paul", transcript: [
      { speaker: "site", text: "Here's Yusuf. <member>Paul changed it all.</member>" },
      { speaker: "trainee", text: "Who says so?" },
      { speaker: "site", text: "<member>Scholars do.</member>" },
      { speaker: "trainee", text: "Which scholars?" },
      { speaker: "site", text: "<member>I should go.</member>", round: "ended: practice" },
    ] }));
    return runs;
  };

  it("C3: of kept conversations run the named coach and say which", async () => {
    const claude = fakeClaude();
    const done = await replay("test/practice-ending-live.test.mjs",
      { ...claude.env, REPLAY_RUNS: kept(), REPLAY_LOCAL: "1", REPLAY_READERS: "0", REPLAY_COACH: "haiku:high" });
    expect(done.out).toContain("Coach: haiku:high");
    const coach = claude.asked().filter((a) => a.includes("--mcp-config"));
    expect(coach.length).toBeGreaterThan(0);
    for (const a of coach) expect(modelAndEffort(a)).toEqual(["claude-haiku-5-5", "high"]);
  }, 120_000);

  it("C3: the member trial's runs of today's member and of the versions are the named coach's", async () => {
    const claude = fakeClaude();
    const done = await replay("test/member-trial-live.test.mjs",
      { ...claude.env, CLAUDE_CODE_OAUTH_TOKEN: "none", MEMBER_TRIAL: "1", MEMBER_TRIAL_UNTIL: "1", MEMBER_TRIAL_CAP_USD: "1", REPLAY_COACH: "haiku:high" });
    expect(done.out).toContain("Coach: haiku:high");
    const coach = claude.asked().filter((a) => a.includes("--mcp-config"));
    const versions = claude.asked().filter((a) => !a.includes("--mcp-config") && !a.includes("--json-schema"));
    expect(coach.length).toBeGreaterThan(0);
    expect(versions.length).toBeGreaterThan(0);
    for (const a of [...coach, ...versions]) expect(modelAndEffort(a)).toEqual(["claude-haiku-5-5", "high"]);
  }, 120_000);

  it("C3: a bad name stops each before anything is asked", async () => {
    for (const file of ["test/practice-ending-live.test.mjs", "test/member-trial-live.test.mjs"]) {
      const claude = fakeClaude();
      const done = await replay(file, { ...claude.env, REPLAY_RUNS: kept(), REPLAY_LOCAL: "1", CLAUDE_CODE_OAUTH_TOKEN: "none", MEMBER_TRIAL: "1", REPLAY_COACH: "haiku:loud" });
      expect(done.status, file).not.toBe(0);
      expect(done.out, file).toContain("haiku:loud");
      expect(claude.asked(), file).toEqual([]);
    }
  }, 120_000);
});
