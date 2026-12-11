import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// of the sizes it names. Chrome on Android asks for a 192 and a 512 pixel icon.
const read = (path: string) => readFileSync(`public/${path}`)
const manifest = JSON.parse(read("manifest.webmanifest").toString("utf8"));

const pngSize = (bytes: Buffer) => `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`;

describe("the app manifest", () => {
  it("is linked from the training page", () => {
    expect(read("index.html").toString("utf8")).toContain('<link rel="manifest" href="/manifest.webmanifest">');
  });
  it("opens the training page in a window of its own", () => {
    expect(manifest.name).toBe("Apologetics Boot Camp");
    expect(manifest.start_url).toBe("/");
    expect(manifest.display).toBe("standalone");
  });
  it("names icons that exist, at the sizes it says", () => {
    for (const icon of manifest.icons) expect(pngSize(read(icon.src.slice(1)))).toBe(icon.sizes);
    const sizes = manifest.icons.filter((i: { purpose: string }) => i.purpose.includes("any")).map((i: { sizes: string }) => i.sizes);
    expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    expect(manifest.icons.some((i: { purpose: string }) => i.purpose.includes("maskable"))).toBe(true);
  });
});
