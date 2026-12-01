import { describe, expect, it } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/index";

const TOKEN = "n".repeat(40);
const OWNER = "o".repeat(40);

// Enough of D1 for this address: the users' names, and the refused sign-ins it writes down.
function env(names: string[], namesToken: string | null = TOKEN): Env {
  const statement = (sql: string) => ({
    bind: () => statement(sql),
    all: async () => ({ results: sql.startsWith("SELECT name FROM users") ? names.map((name) => ({ name })) : [] }),
    first: async () => (sql.includes("COUNT(*)") ? { n: 1 } : null),
    run: async () => ({ meta: { changes: 1 } }),
  });
  return { DB: { prepare: statement }, OWNER_TOKEN: OWNER, NAMES_TOKEN: namesToken ?? undefined } as unknown as Env;
}

const ask = (e: Env, token?: string, path = "/api/name-hashes", method = "GET") =>
  worker.fetch(
    new Request("https://site.test" + path, { method, headers: token ? { authorization: "Bearer " + token } : {} }),
    e,
    {} as ExecutionContext,
  );

describe("GET /api/name-hashes", () => {
  it("gives a salt and one hash per trainee to its own token, and never a name", async () => {
    const res = await ask(env(["Sam Okafor", "José Núñez", "Site round"]), TOKEN);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { salt: string; hashes: string[] };
    expect(body.salt).toMatch(/^[0-9a-f]{32}$/);
    expect(body.hashes).toHaveLength(2);
    expect(JSON.stringify(body)).not.toMatch(/sam|okafor|jos|n[uú]ñez/i);
  });

  it("is shut to the owner's token, a wrong token and no token", async () => {
    for (const token of [OWNER, "x".repeat(40), undefined]) expect((await ask(env(["Sam Okafor"]), token)).status).toBe(401);
  });

  it("is shut while the site has no token for it, or one too short", async () => {
    expect((await ask(env(["Sam Okafor"], null), TOKEN)).status).toBe(401);
    expect((await ask(env(["Sam Okafor"], "short"), "short")).status).toBe(401);
  });

  it("opens nothing else on the site", async () => {
    expect((await ask(env(["Sam Okafor"]), TOKEN, "/api/admin/users")).status).toBe(401);
    expect((await ask(env(["Sam Okafor"]), TOKEN, "/api/status")).status).toBe(401);
    expect((await ask(env(["Sam Okafor"]), TOKEN, "/api/name-hashes", "POST")).status).toBe(404);
  });
});
