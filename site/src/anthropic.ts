// The calls to Claude. The key never leaves the Worker.

import Anthropic from "@anthropic-ai/sdk";
import type { CoachReply, MemberReply, Models, Say } from "./engine";
import { ENDING_PROMPT, ENDING_SCHEMA, endingMessage, readEnding } from "./ending";
import { coachSystem, memberSystem, routerSystem } from "./materials";
import { COACH_MODEL, SMALL_MODEL } from "./pricing";
import type { Usage } from "./pricing";
import type { ChatMessage, Route } from "./round";

export type Record = (role: "coach" | "router" | "member" | "ending", model: string, usage: Usage) => void;

const TOOLS: Anthropic.Tool[] = [
  {
    name: "start_round",
    description:
      "Begin a practice conversation. Another voice plays the member from here; you are called back for a hint or when the round is over.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        setup: {
          type: "string",
          description:
            "The two sentences the trainee hears before the round: who he is talking to, the goal, about how many turns, and in a drill the tactic and what counts as a hit.",
        },
      },
      required: ["setup"],
      additionalProperties: false,
    },
  },
  {
    name: "save_card",
    description: "Save the trainee's card for this session to his training log, replacing this session's earlier card.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { card: { type: "string", description: "The whole card, as the skill describes it." } },
      required: ["card"],
      additionalProperties: false,
    },
  },
];

// The note is kept short by its description and by the prompt; the schema cannot cap a string's length.
const MEMBER_SCHEMA = {
  type: "object",
  properties: {
    note: { type: "string", description: "A few words for yourself, such as the recorded row you answer from. Never heard." },
    line: { type: "string", description: "The member's own words, one to three sentences. This is read aloud." },
  },
  required: ["note", "line"],
  additionalProperties: false,
};

const cached = (text: string) => ({ type: "text" as const, text, cache_control: { type: "ephemeral" as const } });
// Kept for an hour, not five minutes. The coach is often not called for more than five minutes, while
// the member carries a practice conversation, and he then read the materials afresh at full price.
// Writing them for an hour costs 2x the input price, not 1.25x, and is paid about once a session.
const cachedForAnHour = (text: string) => ({ type: "text" as const, text, cache_control: { type: "ephemeral" as const, ttl: "1h" as const } });

export function makeModels(apiKey: string, groupId: string, record: Record): Models {
  const client = new Anthropic({ apiKey });

  async function small(role: "router" | "member", system: string, user: string, maxTokens: number): Promise<string> {
    const res = await client.messages.create({
      model: SMALL_MODEL,
      max_tokens: maxTokens,
      output_config: { effort: "low" },
      system: [cached(system)],
      messages: [{ role: "user", content: user }],
    });
    record(role, res.model, res.usage);
    return res.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
  }

  return {
    async coach(history: ChatMessage[], say: Say = () => {}): Promise<CoachReply> {
      const [shared, own] = coachSystem(groupId);
      const messages: Anthropic.MessageParam[] = history.map((m) => ({ role: m.role, content: m.content }));
      const reply: CoachReply = { text: "" };
      const said: string[] = [];

      // The coach may call a tool and then go on, so ask until it has finished speaking.
      for (let step = 0; step < 4; step++) {
        // No fallback model is named: a request the coach's model declines is not
        // retried on another, dearer one, so every call costs what pricing.ts expects.
        // Streamed, so his words can be spoken as they are written, not once the whole reply is back.
        const stream = client.messages.stream({
          model: COACH_MODEL,
          max_tokens: 4000,
          output_config: { effort: "low" },
          // The conversation so far is cached as well, for five minutes, up to its last message, so each
          // turn pays full price only for what is new. (A one-hour entry must come before a five-minute one.) A long card at the head of a session is paid for once.
          cache_control: { type: "ephemeral" },
          system: [cachedForAnHour(shared), cachedForAnHour(own)],
          tools: TOOLS,
          messages,
        });
        let first = true;
        stream.on("text", (delta) => {
          // What he says after a tool call is a new paragraph.
          if (first && said.length) say("\n\n");
          first = false;
          say(delta);
        });
        const res = await stream.finalMessage();
        record("coach", res.model, res.usage);
        if (res.stop_reason === "refusal") return { text: "", refused: true };

        const results: Anthropic.ToolResultBlockParam[] = [];
        for (const block of res.content) {
          if (block.type === "text") said.push(block.text);
          if (block.type !== "tool_use") continue;
          const input = block.input as { setup?: string; card?: string };
          let content = "Unknown tool.";
          if (block.name === "start_round" && typeof input.setup === "string") {
            reply.startRound = input.setup;
            content = "The round has begun, and the member speaks next. Say nothing more in this turn.";
          } else if (block.name === "save_card" && typeof input.card === "string") {
            reply.card = input.card;
            content = "Saved.";
          }
          results.push({ type: "tool_result", tool_use_id: block.id, content });
        }
        if (res.stop_reason !== "tool_use" || results.length === 0 || reply.startRound) break;
        messages.push({ role: "assistant", content: res.content });
        messages.push({ role: "user", content: results });
      }

      reply.text = said.join("\n\n").trim();
      return reply;
    },

    router(roundSoFar: string, card: string | null): Promise<string> {
      const user = `# The round so far\n\n${roundSoFar}\n\n# The trainee's newest card\n\n${card ?? "He has no card yet."}`;
      return small("router", routerSystem(), user, 1000);
    },

    async member(roundSoFar: string, route: Route): Promise<MemberReply | null> {
      const user = `# The round so far\n\n${roundSoFar}\n\n# The route for this turn\n\n${JSON.stringify(route)}`;
      // Held to { note, line } by the API (structured output); only the line is ever spoken.
      const res = await client.messages.create({
        model: SMALL_MODEL,
        max_tokens: 1000,
        output_config: { effort: "low", format: { type: "json_schema", schema: MEMBER_SCHEMA } },
        system: [cached(memberSystem(groupId))],
        messages: [{ role: "user", content: user }],
      });
      record("member", res.model, res.usage);
      if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens") return null;
      try {
        const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
        const body = JSON.parse(text) as Partial<MemberReply>;
        if (typeof body.note !== "string" || typeof body.line !== "string" || !body.line.trim()) return null;
        return { note: body.note, line: body.line };
      } catch {
        return null;
      }
    },
  };
}

/**
 * Whether the trainee has finished speaking, from his words so far and what the coach last said
 * (ending.ts). Small and quick: thinking off, a short prompt, and a verdict held to one field.
 * Gives null when the answer cannot be read; the page then waits as it did before.
 */
export async function judgeEnding(apiKey: string, heard: string, asked: string | null, record: Record): Promise<boolean | null> {
  const client = new Anthropic({ apiKey, maxRetries: 0, timeout: 5000 });
  const res = await client.messages.create({
    model: SMALL_MODEL,
    max_tokens: 20,
    output_config: { effort: "low", format: { type: "json_schema", schema: ENDING_SCHEMA } },
    system: ENDING_PROMPT,
    messages: [{ role: "user", content: endingMessage(heard, asked) }],
  });
  record("ending", res.model, res.usage);
  return readEnding(res.stop_reason, res.content.map((b) => (b.type === "text" ? b.text : "")).join(""));
}
