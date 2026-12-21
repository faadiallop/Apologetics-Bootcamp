import { describe, expect, it } from "vitest";
import { PRACTICE_TOPICS } from "../src/practice";

// The practice topics added for Jehovah's Witnesses on Dec. 21, 2026. Each is offered by name after the
// topics the group had before, and draws on at least four response bank rows, so the member
// has enough real lines to stay on it. (practice-topics.test.ts checks that the rows exist.)

const ADDED: [string, string][] = [
  ["jesus-michael", "Is Jesus Almighty God, or Michael?"],
  ["organization", "Trust the organization or the Bible?"],
  ["soul-hell", "Is there a soul and a hell?"],
];

describe("Jehovah's Witnesses's added practice topics", () => {
  it("offers each added topic by its name, after the topics the group had before", () => {
    const list = PRACTICE_TOPICS["jehovahs-witnesses"];
    expect(list.slice(-ADDED.length).map((t) => [t.id, t.name])).toEqual(ADDED);
  });

  it("draws each added topic on at least four rows of the response bank", () => {
    for (const [id] of ADDED) {
      const topic = PRACTICE_TOPICS["jehovahs-witnesses"].find((t) => t.id === id);
      expect(topic?.rows.length ?? 0).toBeGreaterThanOrEqual(4);
    }
  });
});
