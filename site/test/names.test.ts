import { describe, expect, it } from "vitest";
import vector from "../../measure/name-vector.json";
import { nameHashes, words } from "../src/names";

describe("name hashes", () => {
  it("match the shared test vector that measure/names.py also meets", async () => {
    expect(await nameHashes(vector.names, vector.salt)).toEqual({ salt: vector.salt, hashes: vector.hashes });
  });

  it("split names into words as measure/names.py does", () => {
    for (const [name, want] of Object.entries(vector.words)) expect(words(name)).toEqual(want);
  });

  it("use a fresh salt each time when none is given", async () => {
    const a = await nameHashes(["Sam Okafor"]);
    const b = await nameHashes(["Sam Okafor"]);
    expect(a.salt).toMatch(/^[0-9a-f]{32}$/);
    expect(a.salt).not.toEqual(b.salt);
    expect(a.hashes).toHaveLength(1);
  });
});
