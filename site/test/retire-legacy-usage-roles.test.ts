import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const read = (name: string): string => readFileSync(fileURLToPath(new URL("../" + name, import.meta.url).href), "utf8");

const COLUMNS = "user_id, session_id, day, at, role, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_micros";

const ROWS = [
  ["u1", "s1", "2026-11-01", 1000, "coach", "claude-sonnet-5-5", 10, 20, 30, 40, 1111],
  ["u1", "s1", "2026-11-01", 1001, "listen", "@cf/openai/whisper-large-v3-turbo", 0, 0, 0, 0, 22],
  ["u2", "s2", "2026-10-02", 2000, "router", "claude-haiku-5-5", 5, 6, 7, 8, 333],
  ["u3", "s3", "2026-10-03", 3000, "member", "claude-sonnet-5-5", 50, 60, 70, 80, 4444],
] as const;

function before(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec(read("schema.sql"));
  const insert = db.prepare(`INSERT INTO usage (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const row of ROWS) insert.run(...row);
  return db;
}

const all = (db: DatabaseSync) =>
  db.prepare(`SELECT id, ${COLUMNS} FROM usage ORDER BY id`).all() as { role: string; cost_micros: number }[];

describe("C2: retire-legacy-usage-roles.sql", () => {
  it("rewrites every router and member row to coach, keeping each row and its cost, and changes nothing else", () => {
    const db = before();
    const rowsBefore = all(db);
    const schemaBefore = db.prepare("SELECT * FROM sqlite_schema ORDER BY name").all();

    db.exec(read("retire-legacy-usage-roles.sql"));

    const expected = rowsBefore.map((r) => ({ ...r, role: r.role === "router" || r.role === "member" ? "coach" : r.role }));
    expect(all(db)).toEqual(expected);
    expect(expected.map((r) => r.role)).toEqual(["coach", "listen", "coach", "coach"]);
    expect(expected.map((r) => r.cost_micros)).toEqual([1111, 22, 333, 4444]);
    expect(db.prepare("SELECT * FROM sqlite_schema ORDER BY name").all()).toEqual(schemaBefore);
  });
});
