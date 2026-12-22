import { describe, expect, it } from "vitest";
import { CHECKED } from "../src/anthropic";
import { pointIsJoined } from "../src/point-reply.mjs";
import { useFakeCoach } from "./fake-claude-code";

// Release run 51136006893 (Latter-day Saints, the second try): the coach's point joined Tyler's "either he was wrong or
// we're reading it wrong" to his later "Joseph Smith's whole story kind of depends on it being gone", the check said
// yes on Grace's question between the two, and the coaching told her she had answered the later claim. A point joined
// from more than one of his lines now goes back to the coach for one claim from one line. Across the 23 points of the
// kept conversations (the point check's cases and that release's three failed endings), it is the only one joined.

const lds = [
 "Member: Hey. So, uh, I still go to church most Sundays, mostly for my family. But I've been reading some stuff lately, and, I don't know, I keep coming back to what we're taught: that after the apostles were killed, there was a falling away, and God took the priesthood off the earth. I mean, that's what we believe. It makes sense, I guess.",
 "Trainee: I hear you, Tyler, but I think that's wrong. Jesus said in Matthew 16 that the gates of Hades will not prevail against his church, so it couldn't have been lost.",
 "Member: Yeah, I've heard that one. But the rock there is revelation, right? Joseph Smith taught that. It's not the building or the people, because people and institutions can fail. So the church could go away, but revelation is what Jesus meant, and revelation came back.",
 "Trainee: That's helpful, Tyler, thanks for explaining it. What makes the rock revelation to you, and not Peter himself or Peter's confession? And when you say people and institutions can fail, how do you square that with Jesus promising the gates of Hades wouldn't prevail?",
 "Member: Honestly, I'm not sure it's me that makes it revelation. That's just how it was taught to me. Joseph Smith said the rock was revelation, and it made sense when I was younger. As for the promise, I guess I always read it as the gates of Hades being death, so the church kept going among the dead, and then came back. I've never thought about it too hard. Is that wrong?",
 "Trainee: It's not wrong to ask, Tyler, and I'm glad you're thinking it through. I'd say Ephesians 3 speaks of God being glorified in the church through all generations, which seems hard to square with the church being gone for centuries. What do you make of that?",
 "Member: Hmm. I mean, I see what you're saying. \"Throughout all generations\" does sound like it just keeps going. I guess I'd say the church was still there in a way, like the Lord still had people who loved him, even without the priesthood. But then that's kind of not what we teach, is it? We say it was gone. I don't know. That one bugs me a little.",
 "Trainee: That's an honest thing to notice, Tyler. What is it about that one that bugs you most?",
 "Member: I think it's that I always just accepted both things together, that the church was lost and that Jesus promised it wouldn't be. And they don't really fit, do they? If he said it wouldn't fail, then either he was wrong or we're reading it wrong. And I don't love where that leads. My whole family is in this. I don't want to make it a big thing.",
 "Trainee: I really appreciate you being that honest, Tyler, and nobody's asking you to make it a big thing. Asking questions doesn't mean you're leaving your family. When you say \"we're reading it wrong,\" what do you think Jesus meant by his promise?",
 "Member: I guess, if I take it straight, he meant his church would still be here. Not perfect, maybe, but here. Honestly that's the plain reading. But then Joseph Smith's whole story kind of depends on it being gone, and Hinckley said if the vision isn't true the whole thing is a fraud. I don't know. I think I'd rather not push this any further tonight. My wife's waiting, and I should get going.",
 "Trainee: Thanks for being so honest tonight, Tyler. Take care, and say hi to your wife."
] as string[];

describe("a point joined from more than one of his lines", () => {
  it("is the release's joined point", () => {
    expect(pointIsJoined("If Jesus said his church wouldn't fail, then either he was wrong or we're reading it wrong, but Joseph Smith's whole story kind of depends on it being gone", lds)).toBe(true);
  });

  it("is not one claim from one line, nor a claim he made again in words one line holds", () => {
    expect(pointIsJoined("Joseph Smith's whole story kind of depends on it being gone, and Hinckley said if the vision isn't true the whole thing is a fraud", lds)).toBe(false);
    const again = ["Member: The Bible says the dead know nothing at all.", "Trainee: What about Paul?", "Member: Ecclesiastes is plain: the dead know nothing at all, and it says it flat out."];
    expect(pointIsJoined("Ecclesiastes is plain: the dead know nothing at all, and it says it flat out.", again)).toBe(false);
  });

  it("is not a short point, nor one his lines do not hold", () => {
    expect(pointIsJoined("Reading it wrong.", lds)).toBe(false);
    expect(pointIsJoined("A feeling from the Holy Ghost settles which church is true for everyone.", lds)).toBe(false);
  });
});

const { ending } = useFakeCoach();

describe("the coach's check of a joined point", () => {
  it("is answered with the site's reply for a joined point, and the check is not asked", async () => {
    const history = [
      { role: "user" as const, content: "Hi." },
      { role: "assistant" as const, content: "Here's Tyler. <member>If he said it wouldn't fail, then either he was wrong or we're reading it wrong.</member>" },
      { role: "user" as const, content: "What do you think he meant?" },
      { role: "assistant" as const, content: "<member>Joseph Smith's whole story kind of depends on it being gone.</member>" },
      { role: "user" as const, content: "Good night, Tyler." },
    ];
    const point = "Either he was wrong or we're reading it wrong, but Joseph Smith's whole story kind of depends on it being gone";
    const { replies } = await ending([[[{ tool: "check_point", input: { point } }], [{ say: "Coach here." }]]], history);
    expect(replies.find(([name]) => name === "check_point")?.[1]).toBe(CHECKED.joined);
  }, 20000);
});
