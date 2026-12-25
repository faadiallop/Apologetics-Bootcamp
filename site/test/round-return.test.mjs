import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { comeBack } from "../rounds/come-back.mjs";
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

// A page that only records what is done to it, in order.
function fakePage(done) {
  const element = (name) => ({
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
