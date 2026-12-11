import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync("public/index.html", "utf8");

describe("the \"gone\" class on #choose, which the site round waits on", () => {
  it("is switched by showView, so the site round can tell when home is shown", () => {
    expect(page).toMatch(/function showView\(id\) \{[^}]*\$\("choose"\)\.classList\.toggle\("gone", id !== "choose"\)/s);
  });
  it("is the class the site round waits on", () => {
    expect(readFileSync("rounds/screens.mjs", "utf8")).toContain("#choose:not(.gone)");
    expect(readFileSync("rounds/bare-browser.mjs", "utf8")).toContain('classList.contains("gone")');
  });
});
