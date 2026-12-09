// The calls to Claude. The key never leaves the Worker.

import Anthropic from "@anthropic-ai/sdk";
import { note } from "./engine";
import type { CoachReply, Models, Say } from "./engine";
import { coachSystem } from "./materials";
import { DRILLS, SAVE_SCHEMAS, SAVE_TOOLS, combineSaves, forTheTool, saveFrom } from "./card";
import type { SaveTool } from "./card";
import { COACH_MODEL } from "./pricing";
import type { Usage } from "./pricing";
import type { ChatMessage } from "./round";

export type Record = (role: "coach", model: string, usage: Usage) => void;

/** How a practice conversation ended, as the coach reports it. For the log; nothing turns on it. */
const ENDINGS = ["goal met", "turns ran out", "crossed to Christ early", "he left the steamroller", "he stopped it", "other"];

export const TOOLS: Anthropic.Tool[] = [
  {
    name: "start_round",
    description:
      "Tell the website that a practice conversation is beginning. Call it once, in the turn where you give the setup and the member's first line, after you have said them, " +
      "and never again while that conversation goes on. " +
      "It changes nothing he hears and nothing about who speaks: you still say the setup and play the member yourself, as the skill directs.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        drill: {
          enum: [...DRILLS],
          description: "What the round drills: the tactic's id, full_conversation for a full conversation, or bridge for crossing to Christ.",
        },
      },
      required: ["drill"],
      additionalProperties: false,
    },
  },
  {
    name: "end_round",
    description:
      "Tell the website that the practice conversation is over. Call it in the turn where you step out to coach the round, or where he stops it, after you have said all he is to hear. " +
      "Do not call it for a time-out with a hint: the round goes on after a hint. It changes nothing he hears.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { how: { type: "string", enum: ENDINGS, description: "How the conversation ended." } },
      required: ["how"],
      additionalProperties: false,
    },
  },
  ...(
    [
      [
        "save_card",
        "Save the written card for this session to his training log, as the skill describes it, replacing this session's earlier one. " +
          "Call it whenever the card's words change.",
      ],
      [
        "save_progress",
        "Save where he stands, for the website's progress screens: his stage, where he is, what is next, his hard tactics, and the tactics and lessons whose entries changed. " +
          "Call it whenever any of these changes: after each lesson's check, after a round, and when he starts a group (the first save of a group must call it).",
      ],
      ["save_round", "Save the round you are coaching, for the website's round screen: its scores and counts, his on-topic score, the passages to review, and new objections met in it. Call it in the turn you coach a round."],
      ["save_milestones", "Save his milestones, for the website's milestone screen: the three members, the days he reached each milestone, rapid-fire, real conversations, coaching and turn to Christ. Call it whenever any of these changes."],
    ] as [SaveTool, string][]
  ).map(([name, what]) => ({
    name,
    description: what + " Call it after you have said all he is to hear in this turn, since he hears nothing while it is written.",
    // The API compiles every strict tool of a request into one grammar, and with all three field tools
    // strict it was refused as too large (Dec 9, 2026; any two compiled). The milestones change least,
    // so theirs is the one left loose: the site checks every save against the whole schema anyway
    // (card.ts), and a save that fails is not kept and the coach is told to send it again.
    strict: name !== "save_milestones",
    input_schema: forTheTool(SAVE_SCHEMAS[name]) as Anthropic.Tool["input_schema"],
  })),
];

/**
 * Room for one reply, thinking included. A card alone can run past 7,000 tokens once it carries
 * many sessions, and a card cut off part-way must never be saved; at 4,000 it could be.
 */
export const COACH_MAX_TOKENS = 16000;

// Kept for an hour, not five minutes: a trainee who stops to pray, or to find and read a passage,
// comes back to materials that need not be read afresh at full price.
// Writing them for an hour costs 2x the input price, not 1.25x, and is paid about once a sitting.
const cachedForAnHour = (text: string) => ({ type: "text" as const, text, cache_control: { type: "ephemeral" as const, ttl: "1h" as const } });

/**
 * How the coach thinks before he speaks. "adaptive" is the model's own way: it thinks first, which
 * on the live site was about four seconds of silence before his first word. "between_tools" has him
 * answer at once and think only between tool calls; Anthropic measured first words at 0.5 seconds
 * with it, and answers right less often. Set by COACH_THINKING in wrangler.jsonc.
 */
export type CoachThinking = "adaptive" | "between_tools";

/** What is sent for the coach with every call, apart from the conversation. The tests send the same. */
export function coachRequest(groupId: string, coachThinking: CoachThinking = "adaptive") {
  const [shared, own] = coachSystem(groupId);
  return {
    model: COACH_MODEL,
    max_tokens: COACH_MAX_TOKENS,
    output_config: { effort: "low" as const },
    thinking: { type: coachThinking },
    system: [cachedForAnHour(shared), cachedForAnHour(own)],
    tools: TOOLS,
  };
}

/**
 * Whether the coach is asked again after a response. Only when he called a tool and has said nothing
 * yet: once he has spoken, his tools only mark the round or save the card, and asking again has him
 * answer the tool's reply aloud ("I've given the setup above. Over to you"), which the trainee hears.
 */
export function askAgain(stop: string | null, toolCalls: number, content: Anthropic.ContentBlock[]): boolean {
  if (stop !== "tool_use" || toolCalls === 0) return false;
  return !content.some((b) => b.type === "text" && b.text.trim() !== "");
}

/**
 * What a tool's reply adds. The coach reads a reply only when he called the tool before he said a
 * word (askAgain), so what it tells him is always true: nothing has been heard. He has by then
 * composed his turn in thought and takes it for spoken: asked "if you have not yet given the setup,
 * give it now", he answered aloud "I've given the setup and his first line above. Your turn." So the
 * reply states the fact, as the site's own note, which he is told to act on.
 */
export const unheard = (then: string) =>
  note(`he has heard nothing from you in this turn, because the tool was called before you spoke. ${then}`);

/** One response from the coach's model: what the loop in coachWith needs of it. */
export interface CoachResponse {
  model: string;
  usage: Usage;
  stop_reason: string | null;
  content: Anthropic.ContentBlock[];
}

/** One call to the coach's model, his words passed to `onText` as they are written. */
export type CallCoach = (messages: Anthropic.MessageParam[], onText: (delta: string) => void) => Promise<CoachResponse>;

/** The coach on the Claude API, paid from the site's key. This is the only way the live site runs. */
export function makeModels(apiKey: string, groupId: string, record: Record, coachThinking: CoachThinking = "adaptive"): Models {
  const client = new Anthropic({ apiKey });
  return coachWith(record, async (messages, onText) => {
    // No fallback model is named: a request the coach's model declines is not
    // retried on another, dearer one, so every call costs what pricing.ts expects.
    // Streamed, so his words can be spoken as they are written, not once the whole reply is back.
    const stream = client.messages.stream({
      ...coachRequest(groupId, coachThinking),
      // The conversation so far is cached as well, for five minutes, up to its last message, so each
      // turn pays full price only for what is new. (A one-hour entry must come before a five-minute one.)
      cache_control: { type: "ephemeral" },
      messages,
    });
    stream.on("text", onText);
    return stream.finalMessage();
  });
}

/** What a tool's reply says, by tool, when he called it before he spoke (see askAgain). */
export const TOOL_REPLIES = {
  start_round: "Noted." + unheard("Give the setup and the member's first line now, in full."),
  end_round: "Noted." + unheard("Close the conversation and coach it now, in full."),
  save_card: "Saved." + unheard("Say now what he is to hear, and nothing about the card."),
  save_progress: "Saved." + unheard("Say now what he is to hear, and nothing about the card."),
  save_round: "Saved." + unheard("Say now what he is to hear, and nothing about the card."),
  save_milestones: "Saved." + unheard("Say now what he is to hear, and nothing about the card."),
};

/**
 * The coach through Claude Code on the owner's own subscription, for a copy of the site on his own
 * machine only (COACH_ENGINE = "claude-code"; see local/README.md). A Worker cannot start a program,
 * so it asks a small bridge on the same machine (local/coach-bridge.mjs), which runs `claude -p`
 * and streams back his words, then the whole response, one JSON object per line.
 */
export function makeBridgeModels(url: string, sessionId: string, groupId: string, record: Record): Models {
  const { system, model, tools } = coachRequest(groupId);
  return coachWith(record, async (messages, onText) => {
    const res = await fetch(url.replace(/\/$/, "") + "/coach", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ session: sessionId, model, system: system.map((s) => s.text), tools, replies: TOOL_REPLIES, messages }),
    }).catch((error: unknown) => {
      throw new Error(`The local coach bridge at ${url} could not be reached (${String(error)}). Start it with "npm run local".`);
    });
    if (!res.ok || !res.body) throw new Error(`The local coach bridge answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let held = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      held += value;
      let at: number;
      while ((at = held.indexOf("\n")) >= 0) {
        const line = held.slice(0, at).trim();
        held = held.slice(at + 1);
        if (!line) continue;
        const m = JSON.parse(line) as { text?: string; done?: CoachResponse; error?: string };
        if (m.error) throw new Error("The local coach failed: " + m.error);
        if (typeof m.text === "string") onText(m.text);
        if (m.done) return m.done;
      }
    }
    throw new Error("The local coach bridge closed before the coach finished.");
  });
}

/** The coach's turn, asked of his model by `call` until he has finished speaking, his tool calls acted on. */
function coachWith(record: Record, call: CallCoach): Models {
  return {
    async coach(history: ChatMessage[], say: Say = () => {}): Promise<CoachReply> {
      const messages: Anthropic.MessageParam[] = history.map((m) => ({ role: m.role, content: m.content }));
      const reply: CoachReply = { text: "" };
      const said: string[] = [];

      // The coach may call a tool and then go on, so ask until he has finished speaking.
      for (let step = 0; step < 4; step++) {
        let first = true;
        const res = await call(messages, (delta) => {
          // What he says after a tool call is a new paragraph.
          if (first && said.length) say("\n\n");
          first = false;
          say(delta);
        });
        record("coach", res.model, res.usage);
        if (res.stop_reason === "refusal") return { text: "", refused: true };
        // Out of room: what was said stands, but a tool call written last may be cut off part-way,
        // so none is acted on. A card is never saved from a cut-off call.
        const cutOff = res.stop_reason === "max_tokens";
        if (cutOff) reply.cutOff = true;

        const results: Anthropic.ToolResultBlockParam[] = [];
        for (const block of res.content) {
          if (block.type === "text") said.push(block.text);
          if (block.type !== "tool_use") continue;
          if (cutOff) {
            if ((SAVE_TOOLS as string[]).includes(block.name)) reply.cardCutOff = true;
            continue;
          }
          const input = block.input as { drill?: string; how?: string };
          let content = "Unknown tool.";
          if (block.name === "start_round") {
            reply.roundStarted = true;
            reply.roundEnded = undefined;
            if (typeof input.drill === "string") reply.drill = input.drill.toLowerCase();
            content = TOOL_REPLIES.start_round;
          } else if (block.name === "end_round") {
            reply.roundEnded = typeof input.how === "string" ? input.how : "other";
            reply.roundStarted = undefined;
            content = TOOL_REPLIES.end_round;
          } else if ((SAVE_TOOLS as string[]).includes(block.name)) {
            const save = saveFrom(block.name as SaveTool, (block.input ?? {}) as { [key: string]: unknown });
            if (save) {
              reply.save = reply.save ? combineSaves(reply.save, save) : save;
              content = TOOL_REPLIES[block.name as SaveTool];
            } else content = "The card was empty, so nothing was saved.";
          }
          results.push({ type: "tool_result", tool_use_id: block.id, content });
        }
        if (!askAgain(res.stop_reason, results.length, res.content)) break;
        messages.push({ role: "assistant", content: res.content });
        messages.push({ role: "user", content: results });
      }

      reply.text = said.join("\n\n").trim();
      return reply;
    },
  };
}
