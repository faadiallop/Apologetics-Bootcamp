import { execFileSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error: a plain script, with no types
import { KEEPS_ASKING_MS } from "../scripts/fetch-rules.mjs";

const read = (path: string) => readFileSync(path);
const version = JSON.parse(read("package.json").toString("utf8")).dependencies["phonon-tts"];

describe("C1: the voice's program", () => {
  beforeAll(() => {
    rmSync("public/voice", { recursive: true, force: true });
    execFileSync("node", ["scripts/fetch-rules.mjs"]);
  }, KEEPS_ASKING_MS + 30_000);

  it("is pinned to one exact version, with its hash in the lockfile", () => {
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    const locked = JSON.parse(read("package-lock.json").toString("utf8")).packages["node_modules/phonon-tts"];
    expect(locked.version).toBe(version);
    expect(locked.integrity).toMatch(/^sha512-/);
  });

  it("is copied into the built site with its licences, by the step that fetches the rules", () => {
    for (const file of ["index.js", "worker.js", "client.js", "fetch.js", "hub.js", "gpu/engine.js", "gpu/kernels.js",
      "wasm/phonon_tts.js", "wasm/phonon_tts_bg.wasm", "wasm/phonon_tts_simd_bg.wasm",
      "wasm-threads/phonon_tts.js", "wasm-threads/phonon_tts_bg.wasm", "wasm-threads/phonon_tts_simd_bg.wasm", "LICENSE-MIT", "LICENSE-APACHE", "THIRD_PARTY_LICENSES.md"]) {
      expect(read(`public/voice/${version}/${file}`).equals(read(`node_modules/phonon-tts/${file}`)), file).toBe(true);
    }
  });

  it("is not kept in the repo", () => {
    expect(execFileSync("git", ["check-ignore", `public/voice/${version}/index.js`]).toString().trim()).not.toBe("");
  });
});

// Threads need shared memory, which a browser gives only to a page served with both headers, whose workers carry the second.
describe("the voice may use several of the processor's cores", () => {
  const rules = read("public/_headers").toString("utf8").replace(/^#.*\n/gm, "").trim().split(/\n(?=\/)/).map((rule) => rule.trim().split(/\n\s*/));
  const headers = (path: string) => rules.find(([p]) => p === path)?.slice(1);

  it("on the training page and in the voice's own files, and nowhere else", () => {
    expect(headers("/")).toEqual(["Cross-Origin-Opener-Policy: same-origin", "Cross-Origin-Embedder-Policy: credentialless"]);
    expect(headers("/voice/*")).toEqual(["Cross-Origin-Embedder-Policy: credentialless"]);
    expect(rules.length).toBe(2);
  });

  it("while the voice detector keeps to the one it has always used", () => {
    const page = read("public/index.html").toString("utf8");
    expect(page).toMatch(/ortConfig: \(ort\) => \{[^}]*ort\.env\.wasm\.numThreads = 1;/);
  });
});
