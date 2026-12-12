import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const text = (path: string) => readFileSync(path, "utf8");
const number = (source: string, name: string) => Number(new RegExp(`\\b${name}\\s*=\\s*(\\d+)`).exec(source)?.[1]);

describe("settings that change only with evidence", () => {
  const vars = JSON.parse(text("wrangler.jsonc").replace(/^\s*\/\/.*$/gm, "")).vars;

  it("keeps the coach thinking first until a graded round shows otherwise", () => {
    expect(vars.COACH_THINKING).toBe("adaptive");
  });
  it("keeps hearing on flux until a timed comparison shows otherwise", () => {
    expect(vars.HEARING).toBe("flux");
  });
});

describe("the timing script", () => {
  it("uses the pause and wait the page uses", () => {
    const page = text("public/index.html");
    const script = text("scripts/time-hearing.mjs");
    expect(number(script, "PAUSE_MS")).toBe(number(page, "PAUSE_MS"));
    expect(number(script, "MORE_MS")).toBe(number(page, "MORE_MS"));
  });
});
