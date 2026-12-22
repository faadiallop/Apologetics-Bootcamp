import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { practiceTools } from "../src/anthropic";
import { PRACTICE_TOPICS, nextPractice, personas, practiceMembers, practiceStart } from "../src/practice";

// The Witness response bank says the Bread of Life cannot run with the former Witness who is done
// with religion (row 28), and none of the six Witness topics draws on his rows (26 to 28). So the
// site never sets him for a practice: not at random, not when asked, and not as the next practice.

const GROUP = "jehovahs-witnesses";
const FORMER = "Ex-Witness, done with religion";

describe("the former Witness done with religion is kept out of practice", () => {
  it("is still one of the group's personas, so the name below is the bank's own", () => {
    expect(personas(GROUP)).toContain(FORMER);
  });

  it("leaves him out of the members a practice can use, and keeps every other persona", () => {
    expect(practiceMembers(GROUP)).not.toContain(FORMER);
    expect(practiceMembers(GROUP)).toEqual(personas(GROUP).filter((m) => m !== FORMER));
    expect(practiceMembers(GROUP).length).toBeGreaterThan(0);
  });

  it("never picks him at random, for any of the six topics", () => {
    for (const topic of PRACTICE_TOPICS[GROUP]) {
      const seen = new Set<string>();
      for (let i = 0; i < personas(GROUP).length; i++) {
        const start = practiceStart(GROUP, { topic: topic.id }, (n) => Math.min(i, n - 1));
        if ("error" in start) throw new Error(start.error);
        seen.add(start.member);
      }
      expect(seen.has(FORMER)).toBe(false);
      expect([...seen].sort()).toEqual([...practiceMembers(GROUP)].sort());
    }
  });

  it("refuses him when a practice asks for him by name", () => {
    expect(practiceStart(GROUP, { topic: "memorial", member: FORMER })).toHaveProperty("error");
  });

  it("does not let the coach propose him as the next practice", () => {
    expect(nextPractice(GROUP, "memorial", FORMER)).toBeNull();
    const end = practiceTools(GROUP).find((t) => t.name === "end_practice")!;
    const props = (end.input_schema as { properties: Record<string, { enum?: string[] }> }).properties;
    expect(props.next_member.enum).not.toContain(FORMER);
    expect(props.next_member.enum).toEqual(practiceMembers(GROUP));
  });

  // The icon group leaves out one member of its own, below.
  it("changes nothing for the other groups", () => {
    for (const g of Object.keys(PRACTICE_TOPICS) as (keyof typeof PRACTICE_TOPICS)[]) {
      if (g !== GROUP && g !== "icon-veneration") expect(practiceMembers(g)).toEqual(personas(g));
    }
  });
});

// Release run 51076284982: at a Coptic church, on the councils topic, the member held only the first three councils
// and argued from the councils. For now the icon group practises with Eastern Orthodox and Catholic members (the
// owner, Dec 22, 2026); the Oriental Orthodox persona and rows stay in the material for later.
describe("the icon group's practice has no Oriental Orthodox member, for now", () => {
  const ICON = "icon-veneration";
  const ORIENTAL = "Oriental Orthodox";
  const bank = readFileSync("../skills/apologetics-boot-camp/sops/icon-veneration/20-response-bank-icon-veneration.md", "utf8");
  const orientalRows = [...bank.matchAll(/^\| *(\d+) *\| \*Oriental Orthodox:\*/gm)].map((m) => Number(m[1]));

  it("keeps the persona and its rows in the material", () => {
    expect(personas(ICON)).toContain(ORIENTAL);
    expect(orientalRows.length).toBeGreaterThan(0);
  });

  it("leaves him out of the members a practice can use, and keeps the others", () => {
    expect(practiceMembers(ICON)).not.toContain(ORIENTAL);
    expect(practiceMembers(ICON)).toEqual(personas(ICON).filter((m) => m !== ORIENTAL));
    expect(practiceStart(ICON, { topic: "councils", member: ORIENTAL })).toHaveProperty("error");
    for (let i = 0; i < personas(ICON).length; i++) {
      const start = practiceStart(ICON, { topic: "councils" }, (n) => Math.min(i, n - 1));
      if ("error" in start) throw new Error(start.error);
      expect(start.member).not.toBe(ORIENTAL);
    }
  });
});
