import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { askSite, conversation } from "../conversations/turn";
import type { Test } from "../conversations/turn";
import { checkCard } from "../src/card";
import { newSession } from "../src/engine";
import { LOCAL, site } from "./coach-turn";
import { post, says, useBridge } from "./stand-ins";

// A conversation test put to the site's own turn (blueprint #391, D8), by the part that drives the site.

const bridge = useBridge();
const TABLE = JSON.parse(readFileSync("../measure/site-tests.json", "utf8")) as Record<string, Test>;
const read = (name: string, file: string) => readFileSync(`../measure/evals/${name}/${file}`, "utf8");
const conversed = (name: string) => ["files/so-far.md", "files/conversation.md"].filter((f) => existsSync(`../measure/evals/${name}/${f}`)).map((f) => read(name, f))[0] ?? "";
const given = (name: string): Test => ({ ...TABLE[name]!, name, prompt: read(name, "prompt.md"), soFar: conversed(name), log: read(name, "files/training-log.md") });
const without = (request: object) => ({ ...request, session: undefined });

describe("C16: the request of a conversation test is the site's own", () => {
  it("C16: a later sitting of his training, with its card, fields, lines and round under way", async () => {
    const test = given("pauses-on-a-drilled-miss");
    const dry = await askSite(test, { dry: true });
    // Only the opening and the first reply are trained for real, so the conversation is cut to them and his last line.
    const short = { ...test, soFar: test.soFar.split("**Daniel:**")[0] + "**Daniel:** What makes you say that?\n" };
    const cut = await askSite(short, { dry: true });
    expect(conversation(short).lines).toHaveLength(2);
    const real = await trained(short, cut.seeded);
    expect(without(cut.request)).toEqual(without(real));
    expect(dry.request.messages.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant", "user", "assistant", "user", "assistant", "user"]);
    expect(dry.request.messages[0]!.content).toContain("I want to train to talk with atheists. I'm training by voice.");
    expect(dry.request.messages[0]!.content).toContain("This is a new sitting of a training already under way");
    expect(dry.request.messages[1]!.content).toContain("<member>I can be good without God.</member>");
    expect(JSON.stringify(dry.request.messages)).not.toContain("No time-out has been called");
  });

  it("C16: a brand-new session where the log holds no card", async () => {
    const test = given("teaches-first-when-he-asks-to-skip");
    const dry = await askSite(test, { dry: true });
    expect(dry.seeded).toBeNull();
    expect(without(dry.request)).toEqual(without(await trained(test, null)));
  });

  it("C16: each test the table asks the site's way has a whole request and fields that pass the site's check of a card", async () => {
    const asked = Object.keys(TABLE).filter((name) => (TABLE[name] as { how?: string }).how === "turn");
    expect(asked).toHaveLength(43);
    for (const name of asked) {
      const dry = await askSite(given(name), { dry: true });
      expect(dry.request.messages.at(-1)!.role, name).toBe("user");
      if (dry.seeded) expect(checkCard(dry.seeded.fields), name).toEqual([]);
      else expect(TABLE[name]!.fields, name).toBeNull();
    }
  }, 60000);

  it("C16: a site note that a test needs waits for his next words", async () => {
    const dry = await askSite({ ...given("teaches-first-when-he-asks-to-skip"), notes: ["the line dropped."] }, { dry: true });
    expect(dry.request.messages.at(-1)!.content).toContain("[Site note, not said by the trainee: the line dropped.]");
  });
});

/** The same sitting trained for real through the site's turn endpoint: what the coach was last sent. */
async function trained(test: ReturnType<typeof given>, seeded: { card: string; fields: object } | null) {
  const { lines, text } = conversation(test);
  const env = site(bridge.env()) as ReturnType<typeof site> & { DB: D1Database };
  const round = test.round as { drill: string } | null;
  if (seeded) {
    const before = Date.now() - 86_400_000;
    await env.DB.prepare("INSERT INTO cards (session_id, user_id, grp, body, saved_at, fields) VALUES ('earlier', 'owner', ?, ?, ?, ?)").bind(test.group, seeded.card, before, JSON.stringify(seeded.fields)).run();
    await env.DB.prepare("INSERT INTO sessions (id, user_id, grp, state, created_at, updated_at) VALUES ('earlier', 'owner', ?, ?, ?, ?)").bind(test.group, JSON.stringify(newSession(null, "2026-01-01")), before, before).run();
  }
  const [opening, reply] = lines;
  const said = says("a", reply!.text);
  if (round) said.lines.splice(-2, 0, { type: "assistant", message: { content: [{ type: "tool_use", id: "t", name: "mcp__coach__start_round", input: { drill: round.drill, member: null } }] } });
  bridge.play(said, says("b", "Go on."));
  const first = await post(env, LOCAL, { group: test.group, text: opening!.text });
  const second = await post(env, LOCAL, { session_id: first.end.session_id, text });
  return second.sent[0]!;
}
