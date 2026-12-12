import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GROUP_IDS } from "../src/card";

const page = readFileSync("public/index.html", "utf8");

describe("the page's list of groups", () => {
  it("names the site's groups, in the site's order", () => {
    const list = page.match(/const GROUPS = (\[.*\]);/)?.[1];
    expect(list).toBeDefined();
    const ids = (JSON.parse(list ?? "[]") as [string, string][]).map(([id]) => id);
    expect(ids).toEqual([...GROUP_IDS]);
  });
});
