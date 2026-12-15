import { getPlatformProxy } from "wrangler";
import { fileURLToPath } from "node:url";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// A real local D1 (the engine `wrangler dev` uses), fresh for each version.
export async function freshDb() {
  const proxy = await getPlatformProxy({ configPath: fileURLToPath(new URL("./wrangler.jsonc", import.meta.url)), persist: { path: mkdtempSync(join(tmpdir(), "proto-")) } });
  return { mf: { dispose: () => proxy.dispose() }, db: proxy.env.DB };
}
