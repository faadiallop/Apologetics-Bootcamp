import { describe, expect, it } from "vitest";
import { CARD_SCHEMA, SAVE_SCHEMAS, SAVE_TOOLS, TACTICS_FOR, saveFrom, checkCard, combineSaves, dayIn, forTheTool, freshCard, mergeCard, zoneOf } from "../src/card";
import { TOOLS } from "../src/anthropic";

const first = { stage: "foundation", beginner: true, next: "The lesson on their error, from Scripture." };

describe("a card's fields", () => {
  it("are kept from a first save that sends only stage, beginner and next, onto the group's fresh card", () => {
    const card = mergeCard(freshCard("islam", "2026-12-01"), first);
    expect(checkCard(card)).toEqual([]);
    expect((card.tactics as unknown[]).length).toBe(9);
  });

  it("are refused from a first save that leaves out what only the coach knows", () => {
    const found = checkCard(mergeCard(freshCard("islam", "2026-12-01"), { stage: "foundation" }));
    expect(found).toContain("card.beginner is missing");
    expect(found).toContain("card.next is missing");
  });

  it("list only the tactics the group's material uses: Jehovah's Witnesses have no experts and facts", () => {
    expect(TACTICS_FOR["jehovahs-witnesses"]).not.toContain("experts_and_facts");
    const base = mergeCard(freshCard("jehovahs-witnesses", "2026-12-01"), first);
    expect((base.tactics as { id: string }[]).map((t) => t.id)).not.toContain("experts_and_facts");
    const wrong = mergeCard(base, {
      tactics: [{ id: "experts_and_facts", status: "drilling", hits: 0, chances: 0, passes_in_row: 0, passes_needed: 2, sets_in_row: 0 }],
    });
    expect(checkCard(wrong).join()).toMatch(/experts_and_facts, which this group's material does not use/);
  });

  it("merge tactics and lessons by id and replace every other field whole", () => {
    const base = mergeCard(freshCard("atheism", "2026-12-01"), first);
    const next = mergeCard(base, {
      tactics: [{ id: "rescues", status: "hard", hits: 2, chances: 5, passes_in_row: 0, passes_needed: 2, sets_in_row: null }],
      lessons: [{ id: "argument", passes_in_row: 1, passes_needed: 2 }],
      hard_tactics: ["rescues"],
    });
    const tactics = next.tactics as { id: string; status: string }[];
    expect(tactics.map((t) => t.id)).toEqual((base.tactics as { id: string }[]).map((t) => t.id));
    expect(tactics.find((t) => t.id === "rescues")!.status).toBe("hard");
    expect(tactics.find((t) => t.id === "gather")!.status).toBe("not_taught");
    expect(next.hard_tactics).toEqual(["rescues"]);
    expect(checkCard(next)).toEqual([]);
    // The site's own fields can't be changed by a save.
    expect(mergeCard(base, { group: "islam", v: 2, started_at: "2020-01-01" }).group).toBe("atheism");
  });

  it("put ids written in another letter case back in the schema's own", () => {
    const card = mergeCard(freshCard("islam", "2026-12-01"), { ...first, stage: "Method", hard_tactics: ["Rescues"] });
    expect(card.stage).toBe("method");
    expect(card.hard_tactics).toEqual(["rescues"]);
    expect(checkCard(card)).toEqual([]);
  });

  it("are refused when a number is out of bounds, a date is not a date, or a field is unknown", () => {
    const base = mergeCard(freshCard("islam", "2026-12-01"), first);
    const found = checkCard(
      mergeCard(base, {
        rapid_fire: 11,
        milestones: { street_ready: "yesterday", capable: null, master: null },
        personas: [{ level: 1, passed: true }],
      }),
    );
    expect(found).toContain("card.rapid_fire must be at most 10");
    expect(found).toContain("card.milestones.street_ready must be a date, YYYY-MM-DD");
    expect(found).toContain("card.personas must have 3 items");
    expect(checkCard({ ...base, extra: 1 })).toContain("card.extra is not a field");
  });

  it("keep a whole last round, scores and the thing to change", () => {
    const base = mergeCard(freshCard("islam", "2026-12-01"), first);
    const round = {
      date: "2026-12-09",
      drill: "rescues",
      round_in_drill: 2,
      counts: [{ id: "rescues", hits: 1, chances: 3 }],
      knowledge: 8,
      wisdom: 7,
      character: 8,
      overall: 7.7,
      passed: false,
      done_well: "You asked how she became a Witness and listened.",
      to_change: { said: "Okay, so in John 1…", better: "I haven't made that claim yet." },
    };
    expect(checkCard(mergeCard(base, { last_round: round }))).toEqual([]);
    expect(checkCard(mergeCard(base, { last_round: { ...round, to_change: null } }))).toEqual([]);
    expect(checkCard(mergeCard(base, { last_round: { ...round, knowledge: 12 } }))).toContain("card.last_round.knowledge must be at most 10");
  });

  it("join two saves of one turn: the later words, and both sets of fields", () => {
    const joined = combineSaves(
      { card: "First.", fields: { stage: "method", tactics: [{ id: "gather", status: "cleared" }] } },
      { fields: { tactics: [{ id: "rescues", status: "hard" }], next: "Rescues again." } },
    );
    expect(joined.card).toBe("First.");
    expect(joined.fields.stage).toBe("method");
    expect((joined.fields.tactics as { id: string }[]).map((t) => t.id)).toEqual(["gather", "rescues"]);
  });
});

// The API's strict mode refuses a tool with numeric bounds or array lengths past one, and caps the
// whole request's strict schemas at 24 optional parameters and 16 that are unions (Dec 2026 docs).
describe("the save tools as the API is sent them", () => {
  const all: unknown[] = [];
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== "object") return;
    all.push(v);
    Object.values(v).forEach(walk);
  };
  const sent = TOOLS.map((t) => t.input_schema);
  sent.forEach(walk);
  const schemas = all as Record<string, unknown>[];

  it("has no keyword strict mode refuses", () => {
    for (const s of schemas) {
      for (const k of ["minimum", "maximum", "maxItems", "minLength", "maxLength", "oneOf"]) expect(s).not.toHaveProperty(k);
      if (typeof s.minItems === "number") expect(s.minItems).toBeLessThanOrEqual(1);
      if (s.type === "object") expect(s.additionalProperties).toBe(false);
    }
  });

  it("stays within the limits on optional and union parameters", () => {
    let optional = 0,
      unions = 0;
    for (const s of schemas) {
      if (s.type === "object" && s.properties) {
        const required = (s.required as string[]) ?? [];
        optional += Object.keys(s.properties).filter((k) => !required.includes(k)).length;
      }
      if (s.anyOf || Array.isArray(s.type)) unions++;
    }
    expect(optional).toBeLessThanOrEqual(24);
    expect(unions).toBeLessThanOrEqual(16);
  });

  // Every strict tool of a request is compiled into one grammar; these five compiled together on
  // Dec 9, 2026, and all six did not. Making another tool strict needs a call to the API first.
  it("makes strict only the tools known to compile together", () => {
    expect(TOOLS.filter((t) => t.strict).map((t) => t.name)).toEqual(["start_round", "end_round", "save_card", "save_progress", "save_round"]);
  });

  it("has every field of every save tool required, since optional fields make the grammar too large", () => {
    for (const s of schemas) if (s.type === "object" && s.properties) expect(s.required).toEqual(Object.keys(s.properties as object));
  });

  it("is the site's own schema less those bounds", () => {
    for (const name of SAVE_TOOLS) expect(forTheTool(SAVE_SCHEMAS[name])).toEqual(TOOLS.find((t) => t.name === name)!.input_schema);
    expect(JSON.stringify(forTheTool(CARD_SCHEMA))).not.toMatch(/"minimum"/);
  });
});

describe("his own day", () => {
  it("is the day in his time zone, not the server's", () => {
    const late = Date.parse("2026-12-10T03:00:00Z");
    expect(dayIn(late, "America/New_York")).toBe("2026-12-09");
    expect(dayIn(late, "UTC")).toBe("2026-12-10");
  });
  it("falls back to UTC for a zone that is not one", () => {
    expect(zoneOf("Not/AZone")).toBe("UTC");
    expect(zoneOf(42)).toBe("UTC");
    expect(zoneOf("Europe/London")).toBe("Europe/London");
  });
});

// What Sonnet 5.5 sent through the strict tools on the real API, Dec 9, 2026 (asked to save a round).
const REAL_CALLS = [["save_progress", {"stage": "method", "beginner": false, "stopped_in": {"kind": "drill", "id": "rescues", "progress": "part_way"}, "next": "The rescues drill.", "hard_tactics": ["rescues"], "tactics": [{"id": "rescues", "status": "hard", "hits": 1, "chances": 3, "passes_in_row": 0, "passes_needed": 2, "sets_in_row": null}], "lessons": []}], ["save_round", {"last_round": {"date": "2026-12-09", "drill": "rescues", "round_in_drill": 1, "counts": [{"id": "rescues", "hits": 1, "chances": 3}], "knowledge": 8, "wisdom": 7, "character": 8, "overall": 7.7, "passed": false, "done_well": "Listened.", "to_change": null}, "on_topic": null, "passages": [], "new_objections": []}]] as [string, Record<string, unknown>][];

describe("a save as the coach's model really sends it", () => {
  it("is merged onto a fresh card and kept", () => {
    const save = REAL_CALLS.map(([tool, input]) => saveFrom(tool as never, input)!).reduce((a, b) => combineSaves(a, b));
    const card = mergeCard(freshCard("jehovahs-witnesses", "2026-12-09"), save.fields, save.objections);
    expect(checkCard(card)).toEqual([]);
    expect((card.last_round as { overall: number }).overall).toBe(7.7);
    expect((card.tactics as { id: string; status: string }[]).find((t) => t.id === "rescues")!.status).toBe("hard");
  });
  it("adds new objections to those on the card, each once", () => {
    const base = mergeCard(freshCard("islam", "2026-12-01"), { stage: "method", beginner: false, next: "x" }, [{ text: "The Bible was changed.", seen: "Round 1" }]);
    const again = mergeCard(base, {}, [{ text: "the bible was changed.", seen: "Round 2" }, { text: "Jesus never said I am God.", seen: "Round 2" }]);
    expect((again.new_objections as unknown[]).length).toBe(2);
  });
});
