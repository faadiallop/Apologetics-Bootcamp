import { execFileSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path);
const version = JSON.parse(read("package.json").toString("utf8")).dependencies["phonon-tts"];

describe("C1: the voice's program", () => {
  beforeAll(() => {
    rmSync("public/voice", { recursive: true, force: true });
    execFileSync("node", ["scripts/fetch-rules.mjs"]);
  }, 30_000);

  it("is pinned to one exact version, with its hash in the lockfile", () => {
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    const locked = JSON.parse(read("package-lock.json").toString("utf8")).packages["node_modules/phonon-tts"];
    expect(locked.version).toBe(version);
    expect(locked.integrity).toMatch(/^sha512-/);
  });

  it("is copied into the built site with its licences, by the step that fetches the rules", () => {
    for (const file of ["index.js", "worker.js", "client.js", "fetch.js", "hub.js", "gpu/engine.js", "gpu/kernels.js",
      "wasm/phonon_tts.js", "wasm/phonon_tts_bg.wasm", "wasm/phonon_tts_simd_bg.wasm", "LICENSE-MIT", "LICENSE-APACHE", "THIRD_PARTY_LICENSES.md"]) {
      expect(read(`public/voice/${version}/${file}`).equals(read(`node_modules/phonon-tts/${file}`)), file).toBe(true);
    }
  });

  it("is not kept in the repo", () => {
    expect(execFileSync("git", ["check-ignore", `public/voice/${version}/index.js`]).toString().trim()).not.toBe("");
  });
});
