import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OUT, PART_BYTES, VOICE_FILES, fetchVoice, partsOf } from "../scripts/fetch-voice.mjs";

// Cloudflare refuses to deploy a static asset over 25 MiB (its Workers limits page, Dec 25, 2026).
const LIMIT = 25 * 1024 * 1024;
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const big = Buffer.alloc(PART_BYTES + 5, 7), small = Buffer.from("a small one");
const FILES = [
  { url: "https://hub.example/big.gguf", sha256: sha256(big), parts: 2 },
  { url: "https://hub.example/small.json", sha256: sha256(small) },
];

describe("the voice's files, as the site serves them", () => {
  let folder, given;
  const build = (files = FILES) => fetchVoice(files, pathToFileURL(folder + "/"));
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "voice-"));
    given = { "big.gguf": big, "small.json": small };
    vi.stubGlobal("fetch", vi.fn(async (url) => new Response(given[url.split("/").pop()])));
  });
  afterEach(() => { vi.unstubAllGlobals(); rmSync(folder, { recursive: true }); });

  it("are cut where they are over what Cloudflare serves, and join into the file again", async () => {
    await build();
    expect(readdirSync(folder).sort()).toEqual(["LICENSE-APACHE", "NOTICE.txt", "big.gguf.1", "big.gguf.2", "small.json"]);
    for (const name of readdirSync(folder)) expect(statSync(join(folder, name)).size, name).toBeLessThanOrEqual(LIMIT);
    expect(sha256(Buffer.concat([1, 2].map((n) => readFileSync(join(folder, `big.gguf.${n}`)))))).toBe(FILES[0].sha256);
    expect(readFileSync(join(folder, "small.json"))).toEqual(small);
  });

  it("are fetched once, and again only where one is missing or broken", async () => {
    await build();
    await build();
    expect(fetch).toHaveBeenCalledTimes(2);
    writeFileSync(join(folder, "big.gguf.2"), "cut off");
    await build();
    expect(fetch.mock.calls.slice(2).map(([url]) => url)).toEqual([FILES[0].url]);
  });

  it("stop the build where what comes is not the file that was tried", async () => {
    given["small.json"] = Buffer.from("something else");
    await expect(build()).rejects.toThrow(/small\.json is not the file/);
    expect(readdirSync(folder)).not.toContain("small.json");
  });

  it("stop the build where a file needs more parts than the page asks for", async () => {
    await expect(build([{ ...FILES[0], parts: undefined }])).rejects.toThrow(/does not fit in 1 parts/);
  });

  it("carry their licence", async () => {
    await build();
    expect(readFileSync(join(folder, "LICENSE-APACHE"), "utf8")).toContain("Version 2.0, January 2004");
    expect(readFileSync(join(folder, "NOTICE.txt"), "utf8")).toMatch(/Gradium[^]*cut into parts/);
  });
});

describe("the files the page asks for", () => {
  it("are pinned, each to one commit and its hash", () => {
    for (const { url, sha256 } of VOICE_FILES) {
      expect(url).toMatch(/\/resolve\/[0-9a-f]{40}\//);
      expect(sha256).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(VOICE_FILES.flatMap(partsOf).length).toBe(new Set(VOICE_FILES.flatMap(partsOf)).size);
  });

  it("are fetched by the step that builds the site, and not kept in the repo", () => {
    const { command } = JSON.parse(readFileSync("wrangler.jsonc", "utf8")).build;
    expect(command).toBe("node scripts/fetch-rules.mjs && node scripts/fetch-voice.mjs");
    expect(OUT.pathname).toMatch(/\/public\/voice-files\/92741c5\/$/);
    expect(execFileSync("git", ["check-ignore", "public/voice-files/92741c5/model.q8.gguf.1"]).toString().trim()).not.toBe("");
  });
});
