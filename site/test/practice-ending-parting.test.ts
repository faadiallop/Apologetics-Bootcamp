import { describe, expect, it } from "vitest";
import { coachRequest, partingToSay } from "../src/anthropic";
import { useFakeCoach } from "./fake-claude-code";

// Run 50937120742 (Jehovah's Witnesses' first try, Jewish people's both): the coach called the check and then ended with
// no words, carrying the member's goodbye inside the coaching without his marks, so the trainee heard the goodbye in the
// coach's voice ("Daniel thanks you and leaves for class"). The end now carries the parting apart, and the website says
// it in his voice, unless he has already spoken in this turn. In the same run the coach again gave a Christian answer
// as the member's point, so the check asks for his own words.

const { ending } = useFakeCoach();

const history = [
  { role: "user" as const, content: "Hi, I'm Grace." },
  { role: "assistant" as const, content: "You're at a friend's dinner table. Here's Daniel. <member>One means one, doesn't it?</member>" },
  { role: "user" as const, content: "Of course, go enjoy the pie, and thank you for talking with me." },
];
const check = { tool: "check_point", input: { point: "'One means one, doesn't it?'" } };
const fields = { worked: "x", try_saying: "x", next_topic: "shema", next_member: "x" };
const end = (parting: string) => ({ tool: "end_practice", input: { parting, coaching: "Coach here. Asking him what 'one' meant was good.", ...fields } });

describe("the parting that the end carries", () => {
  it("is said in his voice, before the coaching, when he said nothing in this turn", async () => {
    const { reply } = await ending([[[check], [end("Thanks, it was good to talk. Now, pie.")]]], history);
    expect(reply.roundEnded).toBe("practice");
    expect(reply.text).toMatch(/^<member>Thanks, it was good to talk\. Now, pie\.<\/member> Coach here\./);
  }, 20000);

  it("is not said again when he gave his goodbye before the check", async () => {
    const { reply } = await ending([[[{ say: "<member>Thanks, it was good to talk.</member>" }, check], [end("Thanks, it was good to talk.")]]], history);
    expect(reply.text.match(/good to talk/g)).toHaveLength(1);
    expect(reply.text).toContain("Coach here.");
  }, 20000);

  it("keeps its marks once only, and says nothing when it is empty", () => {
    expect(partingToSay({ parting: "<member>Go well.</member>" }, [])).toBe("<member>Go well.</member> ");
    expect(partingToSay({ parting: "" }, [])).toBe("");
    expect(partingToSay({ parting: "Go well." }, ["<member>Go well.</member>"])).toBe("");
  });

  it("is asked for apart from the coaching, and the check asks for his own words", () => {
    const tools = coachRequest("jewish-people", "practice").tools;
    const endSchema = tools.find((t) => t.name === "end_practice")!.input_schema as { required: string[] };
    expect(endSchema.required).toEqual(expect.arrayContaining(["parting", "coaching"]));
    const point = (tools.find((t) => t.name === "check_point")!.input_schema as { properties: { point: { description: string } } }).properties.point;
    expect(point.description).toContain("Quote his own words from one of his lines.");
  });
});
