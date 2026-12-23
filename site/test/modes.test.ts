import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { held, json, openPage, type OpenedPage } from "./page-harness";

let page: OpenedPage;
afterEach(() => page?.close());

type Utterance = { text: string; onend?: () => void };

describe("the training's states on the panel", () => {
  it("C2: the panel shows thinking, then speaking, then listening as a training runs", async () => {
    const turn = held();
    page = await openPage(
      (request) => {
        if (request.path === "/api/cards") return json({ groups: {} });
        if (request.path === "/api/status") return json({});
        return turn.response;
      },
      { hash: "#path/islam", stored: { "invite-code": "invited" } },
    );
    const utterances: Utterance[] = [];
    const voice = (page.window as unknown as { speechSynthesis: { speak(u: Utterance): void } }).speechSynthesis;
    voice.speak = (u) => void utterances.push(u);
    const panel = () => page.document.querySelector("#panel-state")!.textContent;

    page.click('[data-act="start"]');
    await page.settle();
    expect(panel()).toBe("Thinking…");

    turn.answer(json({ session_id: "one", reply: "Welcome to the training." }));
    await page.settle();
    expect(panel()).toBe("Coach is speaking");

    const words = utterances.filter((u) => u.text.trim());
    expect(words.map((u) => u.text)).toEqual(["Welcome to the training."]);
    words[0].onend!();
    await page.settle();
    expect(panel()).toBe("Your turn: speak now");
  });
});

describe("the page's modes", () => {
  const script = [...readFileSync("public/index.html", "utf8").matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("\n");

  it("C1: MODES is a frozen object of exactly the six states", () => {
    const declared = script.match(/^const MODES = [^\n]*;$/m);
    expect(declared, "a one-line `const MODES = ...;` in the page's script").not.toBeNull();
    const MODES = new Function(`${declared![0]} return MODES;`)();
    expect(Object.isFrozen(MODES)).toBe(true);
    expect(Object.values(MODES).sort()).toEqual(["idle", "listening", "sending", "speaking", "thinking", "waiting"]);
  });

  it("C1: no assignment or comparison of mode uses a bare string", () => {
    const quote = `["'\`]`;
    const bare = [
      new RegExp(`\\bmode\\s*(?:===?|!==?|=)\\s*${quote}`, "g"),
      new RegExp(`${quote}\\s*(?:===?|!==?)\\s*mode\\b`, "g"),
      new RegExp(`\\bsetMode\\(\\s*${quote}`, "g"),
    ];
    const found = bare.flatMap((pattern) => script.match(pattern) ?? []);
    expect(found).toEqual([]);
  });
});
