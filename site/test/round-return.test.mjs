import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import worker from "../src/index";
import { CAPS } from "../src/sittings";
import { breakLine, CLOSES_AFTER, closedBySite, comeBack, goHome, howEnded, leftRightly, readSittings } from "../rounds/come-back.mjs";
import { gradeTranscript } from "../rounds/grade.mjs";
import { heardTranscript } from "../rounds/heard.mjs";
import { roundCost } from "../rounds/round-cost.mjs";
import { parseRound } from "../rounds/round-file.mjs";

// Blueprint 553, T3: the release's round comes back the next day.

const SITE = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => readFileSync(join(SITE, file), "utf8");
const DAY = 86_400_000;
const NOW = Date.parse("2026-12-25T12:00:00Z");

function database() {
  const db = new DatabaseSync(":memory:");
  db.exec(read("schema.sql"));
  return db;
}

// A page that only records what is done to it, in order. shown: what can be seen on it, where that matters.
function fakePage(done, shown = ["#end"]) {
  const element = (name) => ({
    isVisible: async () => shown.includes(name),
    click: async () => void done.push(`tap ${name}`),
    waitFor: async () => void done.push(`wait ${name}`),
    or: (other) => element(`${name} or ${other.name}`),
    first: () => element(name),
    filter: () => element(`${name} (scores)`),
    name,
  });
  return { locator: element, goto: async (url) => void done.push(`go ${url}`) };
}

describe("C17: the trainee comes back the next day", () => {
  it("is asked for by one line of the round file, with its turns; the short round asks for two", () => {
    expect(parseRound(read("rounds/short-round.md")).comesBack).toBe(2);
    expect(parseRound("**Comes back the next day for:** 3 turns").comesBack).toBe(3);
  });

  it("is not asked for by a round file without that line", () => {
    for (const file of ["rounds/practice-round.md", "rounds/practice-sample.md", "rounds/practice-mode.md", "rounds/testers/beginner.md"]) {
      expect(parseRound(read(file)).comesBack, file).toBe(0);
    }
  });

  it("goes home, sets his own database back a day, and starts his group again", async () => {
    const db = database();
    const state = JSON.stringify({ header: "today is 2026-12-25.", preparing: NOW, messages: ["on 2026-12-25 we began"] });
    for (const user of ["sam", "other"]) {
      db.prepare("INSERT INTO sessions VALUES (?, ?, 'atheism', ?, 8, 5, ?, ?)").run(`s-${user}`, user, state, NOW, NOW);
      db.prepare("INSERT INTO sittings (user_id, session_id, mode, day, started_at, last_at, closed_at) VALUES (?, ?, 'training', '2026-12-25', ?, ?, ?)")
        .run(user, `s-${user}`, NOW, NOW, user === "sam" ? null : NOW);
      db.prepare("INSERT INTO cards (session_id, user_id, grp, body, fields, saved_at) VALUES (?, ?, 'atheism', 'Date: 2026-12-25', ?, ?)").run(`s-${user}`, user, '{"started_at":"2026-12-25"}', NOW);
      db.prepare("INSERT INTO usage (user_id, session_id, day, at, role, model, cost_micros) VALUES (?, ?, '2026-12-25', ?, 'coach', 'm', 5)").run(user, `s-${user}`, NOW);
    }
    // A training's own session, whose state holds no `preparing`, with a sitting that has been closed.
    db.prepare("INSERT INTO sessions VALUES ('training', 'sam', 'atheism', ?, 8, 5, ?, ?)").run(JSON.stringify({ header: "today is 2026-12-25." }), NOW, NOW);
    db.prepare("INSERT INTO sittings (user_id, session_id, mode, day, started_at, last_at, closed_at) VALUES ('sam', 'training', 'training', '2026-12-25', ?, ?, ?)").run(NOW, NOW, NOW);
    // A session whose conversation has been removed, and a card with no fields, as the round's own card is put in.
    db.prepare("INSERT INTO sessions VALUES ('gone', 'sam', 'atheism', '', 1, 0, ?, ?)").run(NOW, NOW);
    db.prepare("INSERT INTO cards (session_id, user_id, grp, body, fields, saved_at) VALUES ('earlier-session', 'sam', 'atheism', 'old', NULL, ?)").run(NOW - DAY);
    const rows = (table, user) => db.prepare(`SELECT * FROM ${table} WHERE user_id = ? ORDER BY 1`).all(user);
    const before = { usage: rows("usage", "sam"), other: ["sessions", "sittings", "cards"].map((t) => rows(t, "other")) };

    const done = [];
    await comeBack(fakePage(done), {
      base: "http://site.test", group: "atheism", userId: "sam", today: "2026-12-25",
      setBack: async (sql) => { done.push("set back"); db.exec(sql); },
    });

    const session = db.prepare("SELECT * FROM sessions WHERE id = 's-sam'").get();
    expect(session).toMatchObject({ created_at: NOW - DAY, updated_at: NOW - DAY, turns: 8, cost_micros: 5 });
    expect(JSON.parse(session.state)).toEqual({ header: "today is 2026-12-24.", preparing: NOW - DAY, messages: ["on 2026-12-24 we began"] });
    expect(JSON.parse(db.prepare("SELECT state FROM sessions WHERE id = 'training'").get().state)).toEqual({ header: "today is 2026-12-24." });
    expect(db.prepare("SELECT closed_at FROM sittings WHERE session_id = 'training'").get().closed_at).toBe(NOW - DAY);
    expect(db.prepare("SELECT state, updated_at FROM sessions WHERE id = 'gone'").get()).toMatchObject({ state: "", updated_at: NOW - DAY });
    expect(rows("sittings", "sam")[0]).toMatchObject({ day: "2026-12-24", started_at: NOW - DAY, last_at: NOW - DAY, closed_at: null });
    expect(db.prepare("SELECT * FROM cards WHERE session_id = 's-sam'").get())
      .toMatchObject({ body: "Date: 2026-12-24", fields: '{"started_at":"2026-12-24"}', saved_at: NOW - DAY });
    expect(db.prepare("SELECT fields, saved_at FROM cards WHERE session_id = 'earlier-session'").get()).toMatchObject({ fields: null, saved_at: NOW - 2 * DAY });
    expect(rows("usage", "sam")).toEqual(before.usage);
    expect(["sessions", "sittings", "cards"].map((t) => rows(t, "other"))).toEqual(before.other);

    const at = (step) => done.findIndex((d) => d.startsWith(step));
    const order = ["tap #end", "wait #choose:not(.gone)", "go http://site.test/", "set back", 'tap #groups [data-group="atheism"]', "tap #start"].map(at);
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});

// The site closes a sitting by itself once a part of the training ends after 20 turns or $0.45. A start that writes the
// whole prompt to the cache spends most of that. What the page shows then is tested in sittings-page.test.ts (C32).
describe("a sitting that the site has closed", () => {
  const closed = ["#sitting-home"];

  it("is an end like the others: he goes home by the only button left, and comes back the next day", async () => {
    expect(await closedBySite(fakePage([], closed))).toBe(true);
    const done = [];
    await comeBack(fakePage(done, closed), { base: "http://site.test", group: "atheism", userId: "sam", today: "2026-12-25", setBack: async () => void done.push("set back") });
    expect(done[0]).toBe("tap #sitting-home");
    expect(done).not.toContain("tap #end");
    expect(done.slice(-3)).toEqual(["set back", 'tap #groups [data-group="atheism"]', "tap #start"]);
  });

  it("is not seen where End can be tapped, and End is then the way home", async () => {
    expect(await closedBySite(fakePage([]))).toBe(false);
    const done = [];
    await goHome(fakePage(done));
    expect(done).toEqual(["tap #end"]);
  });

  it("has ended rightly only where its button led home", () => {
    const done = "This sitting is done", ended = { closedAs: null, home: true, scores: false, why: "You ended the training" };
    expect(leftRightly({ closedAs: done, home: true, scores: false, why: "" })).toEqual({ pass: true, detail: done });
    expect(leftRightly({ closedAs: done, home: false, scores: false, why: "" })).toEqual({ pass: false, detail: `${done}, but its button did not lead home` });
    expect(leftRightly({ closedAs: "Listening", home: true, scores: false, why: "" }).pass).toBe(false);
    // The other ends are held to what they were: home's own line, or the scores of a round he has finished.
    expect(leftRightly(ended)).toEqual({ pass: true, detail: "You ended the training" });
    expect(leftRightly({ ...ended, why: "The coach couldn't be reached" }).pass).toBe(false);
    expect(leftRightly({ ...ended, home: false, scores: true, why: "" })).toEqual({ pass: true, detail: "the round's scores" });
  });

  it("is looked for at the site's own figures", () => {
    expect(CLOSES_AFTER).toEqual({ turns: CAPS.training.partTurns, usd: CAPS.training.aimMicros / 2 / 1_000_000 });
  });

  it("is named in the report, for each sitting", () => {
    const sitting = { closed: false, stopped: false, turns: 8, limit: 8 };
    expect(howEnded([sitting])).toBe("The round's 8 turns were used");
    expect(howEnded([{ ...sitting, turns: 3, stopped: true }])).toBe("The trainee stopped");
    expect(howEnded([{ ...sitting, turns: 1 }])).toBe("The trainee agent gave no reply");
    expect(howEnded([{ ...sitting, coached: true }])).toBe("The practice reached its coaching");
    expect(howEnded([{ ...sitting, closed: true }, { ...sitting, turns: 2, limit: 2 }]))
      .toBe("The site closed the sitting; the next day: the round's 2 turns were used");
    expect(howEnded([{ ...sitting, turns: 1 }, { ...sitting, turns: 2, limit: 2 }]))
      .toBe("The trainee agent gave no reply; the next day: the round's 2 turns were used");
  });
});

describe("C18: the round's report covers both sittings", () => {
  const OWNER = "o".repeat(40);
  // The owner's page, read from a database made from the site's schema.
  async function ownerPage(sittings) {
    const db = database();
    db.prepare("INSERT INTO users (id, name, code_hash, active, created_at) VALUES ('sam', 'Site round', 'h', 1, 1)").run();
    sittings.forEach(({ id, at, turns, cost, card, lines }) => {
      const state = JSON.stringify({ header: "", messages: [], lines });
      db.prepare("INSERT INTO sessions VALUES (?, 'sam', 'atheism', ?, ?, ?, ?, ?)").run(id, state, turns, cost, at, at);
      if (card) db.prepare("INSERT INTO cards (session_id, user_id, grp, body, saved_at) VALUES (?, 'sam', 'atheism', ?, ?)").run(id, card, at);
    });
    const statement = (sql, args = []) => ({
      bind: (...given) => statement(sql, given),
      first: async () => db.prepare(sql).get(...args) ?? null,
      all: async () => ({ results: db.prepare(sql).all(...args) }),
    });
    const env = { DB: { prepare: (sql) => statement(sql) }, OWNER_TOKEN: OWNER };
    const res = await worker.fetch(new Request("https://site.test/api/admin/sessions?user=sam", { headers: { authorization: "Bearer " + OWNER } }),
      env, { waitUntil() {}, passThroughOnException() {} });
    const { sessions } = await res.json();
    // Each session's lines, as this stand-in keeps them: what the owner's page makes of a saved state is tested elsewhere.
    return { sessions, linesOf: async (id) => JSON.parse(db.prepare("SELECT state FROM sessions WHERE id = ?").get(id).state).lines };
  }
  const first = { id: "one", at: NOW - DAY, turns: 9, cost: 400_000, card: "the first card", lines: ["a", "b"] };
  const second = { id: "two", at: NOW, turns: 3, cost: 90_000, card: "the newer card", lines: ["c"] };
  const turnsCheck = "The owner's page shows the session with every turn";
  const twoCheck = "He has two sessions, one for each sitting";
  const closedCheck = "The site closed no sitting before its time";
  const report = async (sittings, answered, comesBack, closed) => {
    const { sessions, linesOf } = await ownerPage(sittings);
    const got = await readSittings({ sessions, linesOf, answered, comesBack, closed });
    return { ...got, sessions, pass: Object.fromEntries(got.checks.map((c) => [c.name, c.pass])) };
  };

  it("counts every turn and cost, puts the older sitting's lines first, and keeps the newest card", async () => {
    const got = await report([first, second], 12, 2);
    expect(got.pass).toEqual({ [turnsCheck]: true, [twoCheck]: true });
    expect(got.lines).toEqual(["a", "b", "c"]);
    expect(got.card).toBe("the newer card");
    expect(roundCost(got.sessions)).toBe(0.49);
  });

  it("keeps the card of the first sitting where the second saved none", async () => {
    expect((await report([first, { ...second, card: null }], 12, 2)).card).toBe("the first card");
  });

  it("fails where a turn is missing from the owner's page", async () => {
    expect((await report([first, second], 13, 2)).pass[turnsCheck]).toBe(false);
  });

  it("fails unless the second sitting was saved as a session of its own", async () => {
    expect((await report([{ ...first, turns: 12 }], 12, 2)).pass).toEqual({ [turnsCheck]: true, [twoCheck]: false });
  });

  it("asks for one session only of a round with no return", async () => {
    expect((await report([first], 9, 0)).pass).toEqual({ [turnsCheck]: true });
    expect((await report([], 0, 0)).pass).toEqual({ [turnsCheck]: false });
  });

  it("fails where the site closed a sitting before 20 turns or $0.45, whichever sitting it was", async () => {
    const closedAfter = async (one, two, closed) => (await report([{ ...first, ...one }, { ...second, ...two }], 12, 2, closed)).pass[closedCheck];
    expect(await closedAfter({}, {}, [false, false])).toBeUndefined();
    expect(await closedAfter({}, {}, [true, false])).toBe(false);
    expect(await closedAfter({ cost: 450_000 }, {}, [true, false])).toBe(true);
    expect(await closedAfter({ turns: 20 }, {}, [true, false])).toBe(true);
    expect(await closedAfter({ cost: 450_000 }, {}, [true, true])).toBe(false);
    expect(await closedAfter({}, { cost: 450_000 }, [false, true])).toBe(true);
    const { checks } = await report([{ ...first, turns: 1, cost: 80_000 }], 1, 0, [true]);
    expect(checks.at(-1)).toEqual({ name: closedCheck, pass: false, detail: "closed at turn 1 and $0.08; its time is turn 20 or $0.45" });
  });

  it("shows where he left and came back, in words given to nobody", async () => {
    const transcript = [
      { speaker: "trainee", text: "Bye." },
      breakLine("Sam"),
      { speaker: "site", text: "What did we say?" },
    ];
    const words = "[Sam went home here, and came back the next day.]";
    expect(transcript[1]).toEqual({ speaker: "break", text: words });
    // What the simulated trainee is given.
    expect(heardTranscript(transcript, "You", "Coach")).toBe(`You: Bye.\n\n${words}\n\nCoach: What did we say?`);
    let prompt = "";
    await gradeTranscript(["x"], transcript, async (p) => ((prompt = p), '{"results":[]}'));
    expect(prompt).toContain(`TRAINEE: Bye.\n\n${words}\n\nSITE: What did we say?`);
  });
});
