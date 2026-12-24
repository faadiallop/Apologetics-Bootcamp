import { describe, expect, it } from "vitest";
import { PRACTICE_TOPICS, bankClaims } from "../src/practice";

// Site rounds 51583116712 and 51586724420 (Dec 24, 2026): on the soul and hell, the Witness was pressed with verses his
// bank had no answer to, and made one up. The verses below are those a trainee brings, most of them from this topic's own
// replies, so for each the bank holds what Witnesses themselves say (the owner, Dec 24, 2026).
describe("the Witness's rows on the soul and hell", () => {
  const topic = PRACTICE_TOPICS["jehovahs-witnesses"].find((t) => t.id === "soul-hell")!;
  const says = new Map(bankClaims("jehovahs-witnesses"));

  it.each(["Luke 23:43", "Phil. 1:23", "2 Cor. 5:8", "Matt. 25:46", "Rev. 20:10", "Rev. 14:11", "Matt. 10:28", "Eccl. 12:7", "Acts 7:59"])("hold his answer to %s", (verse) => {
    expect(topic.rows.some((r) => says.get(r)!.includes(verse))).toBe(true);
  });
});
