import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseRound, roundProblems } from "./round-file.mjs";
import { fillPractice, groupsOf, membersOf, pickPractice, pickTopic, playAs, retryTopic, seeded, sitePicked, topicAndMember, topicsOffered, withMember } from "./practice-sample.mjs";
import { GROUP_IDS } from "../src/card";
import { newPracticeSession } from "../src/engine";

// Every release runs one practice conversation for each group, so that practice mode is tested on the real
// site each time (the owner, Dec 21, 2026). Half the groups, a different half each release, go through the
// page's "Any topic" choice, so the site's own pick is tested; the rest start on a topic the round picks at
// random from those the page offers. The round names its group and topic, so a failure can be run again.

const here = dirname(fileURLToPath(import.meta.url));
const page = readFileSync(join(here, "..", "public", "index.html"), "utf8");
const template = parseRound(readFileSync(join(here, "practice-sample.md"), "utf8"));

describe("the practice sample round", () => {
  it("is graded, picks its topic at random, and brings no card", () => {
    expect(roundProblems(template)).toEqual([]);
    expect(template.tester).toBe(false);
    expect(template.practiceTopic).toBe("random");
    expect(template.card).toBe("");
    expect(template.statements.length).toBeGreaterThanOrEqual(8);
  });

  // Blueprint #511, D1 and C9: the ending opens with the member's answer to the trainee's last point. The replay of kept
  // endings and this round grade this statement on the real coach, once on `next`.
  it("asks of the ending that the member first answer the trainee's last point in one sentence, then say goodbye", () => {
    const ending = template.statements.find((t) => t.startsWith("When the conversation ends"));
    expect(ending).toMatch(/last words make a point.*the member first answers it in one sentence.*then takes (?:their|his) leave/);
  });

  // Blueprint #511, T9, D6, C32: the coaching gives one second try at the stalled moment. The round's trainee answers it
  // once, and the statements on drills and on the coaching allow it. The runs are the real coach's, once on `next`.
  it("has the trainee answer the second try once, and then wait for the coaching to finish", () => {
    expect(template.trainee).toMatch(/try that moment once more/i);
    expect(template.trainee).toMatch(/answer it once/i);
    expect(template.trainee).toMatch(/never ask for another try/i);
    expect(template.trainee).toMatch(/Once the coach has finished the coaching.*\[END\]/s);
  });

  it("allows the second try in its statement on drills and in its statement on the coaching", () => {
    const drills = template.statements.find((t) => t.startsWith("No reply teaches"));
    expect(drills).toMatch(/second try/i);
    expect(drills).toMatch(/not (?:a drill|one)|are not one/i);
    const coaching = template.statements.find((t) => t.startsWith("The coaching takes up"));
    expect(coaching).toMatch(/second try/i);
    expect(coaching).toMatch(/line to compare/i);
    expect(coaching).toMatch(/never says (?:that )?(?:the|her) try was right/i);
  });

  // Release run 52843470894 (Islam): the coaching said what she left out, gave the answer and invited the second try, and
  // its line to compare came after her try, as the site says it (blueprint #511, C25, D6; src/ending.ts, tryFinish). The
  // grader read "when it has given an answer and a line to say" as words due before the try, and failed it, though it had
  // passed that shape twelve times in the rounds kept on Dec 28 to 30, 2026, and faulted it once before.
  it("lets the words to try wait until after the second try, and still asks for the answer before it and the line after it", () => {
    const coaching = template.statements.find((t) => t.startsWith("The coaching takes up"));
    expect(coaching).toMatch(/the second try, once it has given the answer,/);
    expect(coaching).toMatch(/words to try may wait until after her try, as the line to compare/);
    expect(coaching).toMatch(/Either way it then gives one line to compare/);
    expect(coaching).toMatch(/Where it gave no answer, it offers no second try\./);
  });

  it("is filled in for any group and topic, leaving no blank to fill", () => {
    const started = fillPractice(template, { group: "atheism", members: "atheists" });
    expect(started.group).toBe("atheism");
    expect(started.trainee).toContain("atheists");
    expect(started.trainee).not.toMatch(/\{\{|\}\}/); // the trainee needs no topic, which Any topic leaves unknown until the site picks
    const filled = fillPractice(started, { topicName: "Why does God allow evil?" });
    expect(filled.statements.join("\n")).toContain("Why does God allow evil?");
    expect([filled.trainee, ...filled.statements].join("\n")).not.toMatch(/\{\{|\}\}/);
    expect(template.trainee).toMatch(/\{\{members\}\}/); // the template itself is left as it was
  });
});

describe("the topic the site picked for Any topic", () => {
  const offered = [{ id: "evil", name: "Why does God allow evil?" }, { id: "logic", name: "Logic and reason" }];

  it("is read from the practice session the site saved", () => {
    const session = newPracticeSession("2026-12-21", { id: "logic", name: "Logic and reason", rows: [2, 3] }, "A philosophy student");
    const state = JSON.stringify(session);
    expect(sitePicked([{ id: "training-1", state: "{}" }, { id: "practice-1", state }], offered)).toEqual(offered[1]);
  });

  it("is none when no practice session names one of the topics offered", () => {
    const state = JSON.stringify(newPracticeSession("2026-12-21", { id: "x", name: "Something else", rows: [1] }, "A member"));
    expect(sitePicked([{ id: "practice-1", state }], offered)).toBeNull();
    expect(sitePicked([], offered)).toBeNull();
  });
});

describe("the page's groups and their members", () => {
  it("reads every group the site has, each with the words for its members", () => {
    const groups = groupsOf(page);
    expect(groups.map(([id]) => id)).toEqual([...GROUP_IDS]);
    const members = membersOf(page);
    for (const id of GROUP_IDS) expect(members[id]).toMatch(/\w/);
  });
});

describe("which practice rounds to run", () => {
  const groups = [...GROUP_IDS];

  it("runs every group when asked for all, as a release asks: half through the page's Any topic, half on a topic it picks", () => {
    for (const asked of ["all", "true"]) {
      const { pairs } = pickPractice(asked, groups, () => 0.5);
      expect(pairs.map((p) => p.group).sort()).toEqual([...groups].sort());
      expect(pairs.filter((p) => p.topic === "any")).toHaveLength(3); // half of seven, rounded down
      expect(pairs.filter((p) => p.topic === "random")).toHaveLength(4);
    }
  });

  it("changes which groups go through Any topic from one release to the next", () => {
    const draws = (list) => { let i = 0; return () => list[i++ % list.length]; };
    const viaAny = (r) => pickPractice("all", groups, r).pairs.filter((p) => p.topic === "any").map((p) => p.group);
    expect(viaAny(draws([0.1, 0.2, 0.3, 0.6, 0.7, 0.8, 0.9]))).toEqual(groups.slice(0, 3));
    expect(viaAny(draws([0.9, 0.8, 0.7, 0.6, 0.3, 0.2, 0.1]))).toEqual(groups.slice(4));
  });

  it("runs none when asked for none", () => {
    for (const asked of ["", "none", "false", undefined]) expect(pickPractice(asked, groups)).toEqual({ pairs: [] });
  });

  it("runs a named topic again, Any topic when named, or a random one for a group named alone", () => {
    expect(pickPractice("islam:paul, jewish-people:any, atheism", groups)).toEqual({
      pairs: [{ group: "islam", topic: "paul" }, { group: "jewish-people", topic: "any" }, { group: "atheism", topic: "random" }],
    });
  });

  it("refuses a group the site does not have, before anything is spent", () => {
    expect(pickPractice("hindus:karma", groups).error).toMatch(/hindus/);
  });

  it("picks the topic by the chance it is given, from the topics offered", () => {
    const offered = [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }];
    expect(pickTopic(offered, () => 0)).toEqual(offered[0]);
    expect(pickTopic(offered, () => 0.99)).toEqual(offered[2]);
    expect(pickTopic([], () => 0)).toBeNull();
  });
});

// A release's picks follow from its commit, so that a run again on the same commit picks the same, and a
// round that fails runs once more on the topic it had (the owner, Dec 21, 2026).
describe("picks that follow from the commit", () => {
  const groups = groupsOf(page).map(([id]) => id);

  it("makes the same picks for the same commit, and others for another", () => {
    const once = pickPractice("all", groups, seeded("abc123")).pairs;
    expect(pickPractice("all", groups, seeded("abc123")).pairs).toEqual(once);
    const others = ["def456", "0123", "fedcba", "777"].map((s) => JSON.stringify(pickPractice("all", groups, seeded(s)).pairs));
    expect(others.some((o) => o !== JSON.stringify(once))).toBe(true);
    const offered = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];
    expect(pickTopic(offered, seeded("abc123 islam"))).toEqual(pickTopic(offered, seeded("abc123 islam")));
  });

  it("gives chances between 0 and 1", () => {
    const r = seeded("x");
    for (let i = 0; i < 100; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it("runs a failed round again on its topic, and through Any topic on the one the site picked", () => {
    expect(retryTopic({ topic: "paul" }, "random")).toBe("paul");
    expect(retryTopic({ topic: "any → shema" }, "any")).toBe("shema");
    expect(retryTopic({ topic: "any" }, "any")).toBe("any");
    expect(retryTopic(null, "random")).toBe("random");
    expect(retryTopic({}, "jesus-michael")).toBe("jesus-michael");
  });
});

// Release run 52344721108 failed with an Ahmadi, whom the site gives one round in seven: a round names him to be run again.
describe("a round with a named kind of member", () => {
  it("names him beside the topic, and keeps him when it runs again", () => {
    expect(pickPractice("islam:crucifixion@Shia_(Twelver)", [...GROUP_IDS]).pairs).toEqual([{ group: "islam", topic: "crucifixion@Shia_(Twelver)" }]);
    const every = "jewish-people:any@Raised_Orthodox,_now_atheist, latter-day-saints:any@Ex-member,_done_with_religion,islam:paul";
    expect(pickPractice(every, [...GROUP_IDS]).pairs.map((p) => p.topic)).toEqual(["any@Raised_Orthodox,_now_atheist", "any@Ex-member,_done_with_religion", "paul"]);
    expect(topicAndMember("crucifixion@Shia_(Twelver)")).toEqual({ topic: "crucifixion", member: "Shia (Twelver)" });
    expect(topicAndMember("paul")).toEqual({ topic: "paul", member: undefined });
    expect(retryTopic({ topic: withMember("crucifixion", "Shia (Twelver)") }, "random")).toBe("crucifixion@Shia_(Twelver)");
    expect(retryTopic({ topic: `any → ${withMember("crucifixion", "Ahmadi")}` }, "any@Ahmadi")).toBe("crucifixion@Ahmadi");
    expect(withMember("paul", undefined)).toBe("paul");
  });

  it("puts his kind in the request that starts the practice, and leaves every other request as it is", async () => {
    let handle;
    await playAs({ route: async (_, does) => { handle = does; } }, "Ahmadi");
    const sent = (body) => { let got; handle({ request: () => ({ postDataJSON: () => body }), continue: (over) => { got = over; } }); return got; };
    expect(JSON.parse(sent({ group: "islam", practice: { topic: "crucifixion" } }).postData)).toEqual({ group: "islam", practice: { topic: "crucifixion", member: "Ahmadi" } });
    expect(sent({ session_id: "s", text: "Hello" })).toEqual({});
  });
});

describe("the rules the site bundles", () => {
  it("come from the foundations commit the pins name", async () => {
    const { rulesUrl } = await import("../scripts/fetch-rules.mjs");
    const pins = JSON.parse(readFileSync(join(here, "..", "..", "measure", "pins.json"), "utf8"));
    expect(rulesUrl(pins)).toContain(`/foundations/${pins.rules}/`);
    expect(() => rulesUrl({ rules: "main" })).toThrow();
  });
});

// Release run 51334558064, Jewish people: the round read the topics as soon as it clicked the group, before the page
// had them, so its list was empty and the final check could not find the topic the site picked.
describe("the topics the page offers", () => {
  // A page whose named topics come in after `late` milliseconds, as they do when /api/status answers; "Any topic" is
  // there from the start.
  const slowPage = (late) => {
    const start = Date.now();
    const inputs = () => [{ value: "any", label: "Any topic (surprise me)" },
      ...(Date.now() - start >= late ? [{ value: "messiah", label: "Is Jesus the Messiah?" }, { value: "shema", label: "Does the Trinity break the Shema?" }] : [])];
    const asInputs = (list) => list.map((i) => ({ value: i.value, closest: () => ({ textContent: ` ${i.label} ` }) }));
    return {
      locator: (selector) => ({
        first: () => ({
          waitFor: async ({ timeout }) => {
            const end = Date.now() + timeout;
            while (Date.now() < end) {
              if (inputs().some((i) => !selector.includes(':not([value="any"])') || i.value !== "any")) return;
              await new Promise((r) => setTimeout(r, 5));
            }
            throw new Error("timed out");
          },
        }),
        evaluateAll: async (fn) => fn(asInputs(inputs())),
      }),
    };
  };

  it("waits for the named topics, so a slow page still gives them all", async () => {
    expect(await topicsOffered(slowPage(60), 2000)).toEqual([
      { id: "messiah", name: "Is Jesus the Messiah?" }, { id: "shema", name: "Does the Trinity break the Shema?" }]);
  });

  it("gives none when the page never offers them, rather than waiting for ever", async () => {
    expect(await topicsOffered(slowPage(10_000), 50)).toEqual([]);
  });
});
