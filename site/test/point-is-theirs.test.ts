import { describe, expect, it } from "vitest";
import { pointIsTheirs } from "../src/point-owner.mjs";

// Release run 51044175882 (Witnesses, first try): the coach gave the point check a line of the trainee's as the
// member's strongest point, the check rightly said none of her lines replied to her own line, and the coaching then
// told her she had left his point unanswered when she had answered it. The lines below are from that round's
// report; the point is as the coach gave it (the report keeps its first 120 characters).
const lines = [
  "Member: Jesus said in John chapter six that we must eat his flesh and drink his blood. But that was a metaphor.",
  "Trainee: Good afternoon, Daniel. I think you're wrong that it's only a metaphor, because Jesus said 'My flesh is real food, and My blood is real drink.'",
  "Member: Well, 'real' there means true. I mean, it means genuine, not literal. Jesus often used figures, like when he said he was the door.",
  "Trainee: Daniel, in John 6:53 Jesus says, 'Unless you eat the flesh of the Son of Man and drink His blood, you have no life in you,' and where does he tell only some to eat?",
  "Member: Well, he doesn't say it there, I'll grant you. But that's because John 6 wasn't about the Memorial. Surely you can see those are two different occasions.",
];

describe("a point the coach gives the check is his, not theirs", () => {
  it("knows the trainee's own line, as the coach gave it in that round", () => {
    const point = "In John 6:53 Jesus says, 'Unless you eat the flesh of the Son of Man and drink His blood, you have no life in you,' and ";
    expect(pointIsTheirs(point, lines)).toBe(true);
  });

  it("takes the member's own point, quoted or put in a few words", () => {
    expect(pointIsTheirs("Daniel said, 'Surely you can see those are two different occasions,' meaning John 6 is not the Memorial.", lines)).toBe(false);
    expect(pointIsTheirs("That John 6 is a metaphor, not about the Memorial.", lines)).toBe(false);
  });

  it("takes a verse both of them said", () => {
    const both = [...lines, "Member: Yes, 'unless you eat the flesh of the Son of Man and drink His blood' is what it says, but by faith."];
    expect(pointIsTheirs("He said 'unless you eat the flesh of the Son of Man and drink His blood' is about faith.", both)).toBe(false);
  });

  it("takes any point when there is nothing to compare", () => {
    expect(pointIsTheirs("", lines)).toBe(false);
    expect(pointIsTheirs("Anything at all he might have said here.", [])).toBe(false);
  });
});
