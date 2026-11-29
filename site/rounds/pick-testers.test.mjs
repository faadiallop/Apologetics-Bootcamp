import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { pickTesters, testerNames } from "./pick-testers.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const KNOWN = ["arguer", "beginner", "harsh", "zealous"];

describe("testerNames", () => {
  it("takes every .md file but the README", () => {
    expect(testerNames(["README.md", "zealous.md", "arguer.md", "notes.txt"])).toEqual(["arguer", "zealous"]);
  });

  it("finds the four testers in the repo", () => {
    expect(testerNames(readdirSync(join(here, "testers")))).toEqual(KNOWN);
  });
});

describe("pickTesters", () => {
  it("runs every tester for all, or for true, which a release passes", () => {
    expect(pickTesters("all", KNOWN)).toEqual({ names: KNOWN });
    expect(pickTesters("true", KNOWN)).toEqual({ names: KNOWN });
    expect(pickTesters(true, KNOWN)).toEqual({ names: KNOWN });
  });

  it("runs none for blank, none or false", () => {
    for (const asked of ["", "  ", "none", "false", false, undefined]) expect(pickTesters(asked, KNOWN)).toEqual({ names: [] });
  });

  it("runs only the testers named, in the order asked, once each", () => {
    expect(pickTesters("zealous,arguer", KNOWN)).toEqual({ names: ["zealous", "arguer"] });
    expect(pickTesters(" Zealous, arguer zealous ", KNOWN)).toEqual({ names: ["zealous", "arguer"] });
  });

  it("refuses an unknown name and lists the real ones", () => {
    expect(pickTesters("zealous,argeur", KNOWN)).toEqual({
      error: "No tester named argeur. The testers are: arguer, beginner, harsh, zealous.",
    });
  });
});

describe("the command line", () => {
  const run = (asked) => spawnSync(process.execPath, [join(here, "pick-testers.mjs"), asked], { encoding: "utf8" });

  it("prints one round file a line", () => {
    const out = run("zealous,arguer");
    expect(out.status).toBe(0);
    expect(out.stdout.trim().split(/\r?\n/)).toEqual(["rounds/testers/zealous.md", "rounds/testers/arguer.md"]);
  });

  it("exits 1 with the reason for an unknown name", () => {
    const out = run("nobody");
    expect(out.status).toBe(1);
    expect(out.stderr).toContain("No tester named nobody");
  });
});
