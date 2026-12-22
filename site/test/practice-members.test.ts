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

  it("changes nothing for the other groups", () => {
    for (const g of Object.keys(PRACTICE_TOPICS) as (keyof typeof PRACTICE_TOPICS)[]) {
      if (g !== GROUP) expect(practiceMembers(g)).toEqual(personas(g));
    }
  });
});
