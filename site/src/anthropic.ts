import Anthropic from "@anthropic-ai/sdk";
import { note } from "./engine";
import type { CoachReply, Models, Say } from "./engine";
import { coachSystem, practiceSystem } from "./materials";
import { DRILLS, SAVE_SCHEMAS, SAVE_TOOLS, combineSaves, forTheTool, saveFrom } from "./card";
import type { GroupId, SaveTool } from "./card";
import { PRACTICE_TOPICS, practiceMembers } from "./practice";
import type { Mode } from "./sittings";
import { COACH_MODEL } from "./pricing";
import type { Usage } from "./pricing";
import type { ChatMessage } from "./round";
import { toolMarkupFilter, withoutToolMarkup } from "./markup";
import { POINT_SLOT, conversationLines, pointAnswer, pointCheckRequest } from "./point-check";
import { REPLY_SLOT, pointIsJoined } from "./point-reply.mjs";
import type { PointCheck } from "./point-check";
import { pointIsTheirs } from "./point-owner.mjs";
import { nextPracticeToSay } from "./next-practice";

export type Record = (role: "coach", model: string, usage: Usage) => void;

const ENDINGS: { [how: string]: string } = {
  "goal met": "the round's goal was met, and the member left",
  "turns ran out": "the round reached the turns the skill gives it under \"How long a round runs\" without its goal met, and the member left",
  "crossed to Christ early": "he turned to Christ before the round's goal was met, and the round ended there",
  "he left the steamroller": "in the steamroller drill, he left at the third interruption",
  "he stopped it": "he asked to stop the conversation before it ended",
  other: "none of the others",
};
const HOW_IT_ENDED =
  "How the conversation ended: " + Object.entries(ENDINGS).map(([how, meaning]) => `"${how}": ${meaning}`).join("; ") + ".";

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
        member: {
          enum: [1, 2, 3, null],
          description:
            "For a full conversation in the last stage: which of his group's first three personas you play in it, 1, 2 or 3. " +
            "Play the member in hand, the first he has not passed, as that persona is written; the website credits a pass only to the member in hand. null for every other round.",
        },
      },
      required: ["drill", "member"],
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
      properties: { how: { type: "string", enum: Object.keys(ENDINGS), description: HOW_IT_ENDED } },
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

export function practiceTools(groupId: GroupId): Anthropic.Tool[] {
  return [
    {
      name: "start_practice",
      description:
        "Tell the website that the practice conversation is beginning. Call it once, in your first turn, after you have set the scene and given the member's first line. " +
        "It changes nothing they hear.",
      strict: true,
      input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
    },
    {
      name: "check_point",
      description:
        "Ask the website whether they replied to one point of the member's. Call it once, in the turn the conversation ends, before you say anything in that turn, " +
        "and alone, with no other tool beside it: give the member's strongest point in one sentence. It answers yes or no from the conversation, " +
        "and you then give the member's parting and the coaching by that answer, and only then call end_practice.",
      strict: true,
      input_schema: {
        type: "object",
        properties: { point: { type: "string", description: "The member's strongest point, in one sentence: a claim he made for his side, as he put it, not an answer to it. Quote his own words from one of his lines." } },
        required: ["point"],
        additionalProperties: false,
      },
    },
    {
      name: "end_practice",
      description:
        "Tell the website that the practice conversation is over, and what to show of your coaching. Call it once, in the turn you give the member's parting and the coaching, after you have said all of it. " +
        "It changes nothing they hear.",
      strict: true,
      input_schema: {
        type: "object",
        properties: {
          parting: {
            type: "string",
            description: "The member's parting, his own spoken words only, which the website says in his voice before the coaching. " +
              "Leave it empty only if he has already said goodbye in this turn; if their last words asked him something, he answers it briefly as he leaves.",
          },
          coaching: {
            type: "string",
            description: "The coaching in full, in your own voice, word for word as it is said aloud, with none of the member's words, " +
              "in plain spoken sentences that run on as speech, with no heading and no labels (not \"Coaching.\" or \"A line that worked:\"). " +
              "If you have not said the parting and the coaching in this turn after the check's answer, the website says them for them, the parting in his voice.",
          },
          worked: { type: "string", description: "The line of theirs that worked, quoted in their own words." },
          try_saying: { type: "string", description: "The better words you gave them to try, as a line they could say." },
          next_topic: {
            type: "string",
            enum: PRACTICE_TOPICS[groupId].map((t) => t.id),
            description: "The next practice's topic, by its id, one of the group's topics: " + PRACTICE_TOPICS[groupId].map((t) => `${t.id} (${t.name})`).join(", ") + ".",
          },
          next_member: { type: "string", enum: practiceMembers(groupId), description: "The next practice's kind of member: one of the group's personas, by name." },
        },
        required: ["parting", "coaching", "worked", "try_saying", "next_topic", "next_member"],
        additionalProperties: false,
      },
    },
  ];
}

export const CARD_AND_THINKING_ROOM_TOKENS = 16000;

const cachedForAnHour = (text: string) => ({ type: "text" as const, text, cache_control: { type: "ephemeral" as const, ttl: "1h" as const } });

export function coachRequest(groupId: string, mode: Mode = "training") {
  const [shared, own] = mode === "practice" ? practiceSystem(groupId) : coachSystem(groupId);
  return {
    model: COACH_MODEL,
    max_tokens: CARD_AND_THINKING_ROOM_TOKENS,
    output_config: { effort: "low" as const },
    thinking: { type: "adaptive" as const },
    system: [cachedForAnHour(shared), cachedForAnHour(own)],
    tools: mode === "practice" ? practiceTools(groupId as GroupId) : TOOLS,
  };
}

export function askAgain(stop: string | null, toolCalls: number, content: Anthropic.ContentBlock[], early = earlyEnds(content)): boolean {
  if (stop !== "tool_use" || toolCalls === 0) return false;
  // The coaching waits on the check's answer, so a check always gets its answer back, and an end called beside it,
  // before the coaching, is refused and asked again.
  const ends = content.filter((b) => b.type === "tool_use" && b.name === "end_practice" && !early.has(b.id));
  if ((early.size || content.some((b) => b.type === "tool_use" && b.name === "check_point")) && !ends.length) return true;
  return !content.some((b) => b.type === "text" && b.text.trim() !== "");
}

/** The coach's own words in a text: what is left outside the member's marks (his goodbye is inside them). */
export const coachWords = (text: string) => /\p{L}/u.test(text.replace(/<member>[\s\S]*?(<\/member>|$)/g, ""));

/** The one rule for ending a practice: the first end_practice of a turn is refused unless the coach has called
 *  check_point and then said words of his own (the coaching, outside the member's marks). Only one end is refused, so
 *  the next one is always taken. Today's practice rounds ended without coaching in three orders, each of which this
 *  refuses once: the check and the end together after the goodbye (run 50901233975), the same with the check called
 *  again beside the next end (runs 50907920026, 50917307188), and the goodbye and the end with no check (run
 *  50922215963). The state carries across the asks of one turn. */
export type EndState = { checked: boolean; coached: boolean; refused: boolean; sayFor?: string };
export const newEndState = (): EndState => ({ checked: false, coached: false, refused: false });
export function earlyEnds(content: Anthropic.ContentBlock[], state: EndState = newEndState()): Set<string> {
  const early = new Set<string>();
  for (const b of content) {
    if (b.type === "text" && state.checked && coachWords(b.text)) state.coached = true;
    if (b.type !== "tool_use") continue;
    if (b.name === "check_point") state.checked = true;
    else if (b.name === "end_practice" && !state.refused && !(state.checked && (state.coached || coachingToSay(b.input)))) {
      early.add(b.id);
      state.refused = true;
    } else if (b.name === "end_practice" && !state.coached && !state.sayFor && coachingToSay(b.input)) state.sayFor = b.id;
  }
  return early;
}

/** The coaching that end_practice carries, when it has words of the coach's own. Practice rounds of Dec 21, 2026 (run
 *  50929761888, both tries): after the member's parting and the check, the coach called end_practice with no words,
 *  and again after its refusal, so he never coached; the website says the coaching the end carries in that case. */
export function coachingToSay(input: unknown): string {
  const text = typeof (input as { coaching?: unknown } | null)?.coaching === "string" ? (input as { coaching: string }).coaching.trim() : "";
  return text && coachWords(text) ? spokenCoaching(withoutToolMarkup(text)) : "";
}

/** The carried coaching as speech: run 50951048960 (Jehovah's Witnesses, the release's second try) carried it as a
 *  form, opening with the heading "Coaching." and the label "A line that worked:", and the website said both aloud.
 *  A heading before it, and the labels of the coaching's parts, are left out; the lines run on as speech. */
const COACHING_LABEL = new RegExp(
  "(^|[.!?]\\s+)(?:\\*\\*)?(?:(?:a\\s+)?lines?\\s+that\\s+worked|what\\s+worked|(?:his\\s+|the\\s+member's\\s+)?strongest\\s+point|" +
    "better\\s+words(?:\\s+to\\s+try)?|words\\s+to\\s+try|(?:the\\s+)?next\\s+practice)(?:\\*\\*)?\\s*:\\s*", "gi");
export function spokenCoaching(text: string): string {
  return text
    .replace(/^\s*(?:the\s+)?coaching\s*[.:\-\u2013\u2014]\s*/i, "")
    .split("\n")
    .map((line) => line.replace(/^\s*[-*\u2022]\s*/, "").replace(COACHING_LABEL, "$1").trim())
    .filter(Boolean)
    .join(" ")
    .trim();
}

/** The member's parting that end_practice carries, in his marks, when he has said nothing in this turn. */
export function partingToSay(input: unknown, said: string[]): string {
  const raw = (input as { parting?: unknown } | null)?.parting;
  const words = typeof raw === "string" ? raw.replace(/<\/?member>/g, "").trim() : "";
  if (!/\p{L}/u.test(words) || said.some((t) => t.includes("<member>"))) return "";
  return `<member>${words}</member> `;
}

/** Whether words follow the check in this content: the local bridge answered it within its run, so they did. */
const answeredWithin = (content: Anthropic.ContentBlock[], id: string) => {
  const at = content.findIndex((b) => b.type === "tool_use" && b.id === id);
  return content.slice(at + 1).some((b) => b.type === "text" && b.text.trim() !== "");
};

export const unheard = (then: string) =>
  note(`he has heard nothing from you in this turn, because the tool was called before you spoke. ${then}`);

export const CHECKED = {
  yes: "Yes: they replied to it." + note("now coach the round, with the member's parting first if he has not yet left: say that they did answer this point, quote a few words of their reply exactly as they said them, and give a fuller answer. The yes is for this point alone: never say that another point of his was answered."),
  /** A yes with her reply, confirmed in one of her lines (src/point-reply.mjs, run 51051093906). */
  yesWith: (reply: string) => `Yes: they replied to it, in their line "${reply}".` + note("now coach the round, with the member's parting first if he has not yet left: say that they did answer this point, quote a few of those words of theirs exactly, and give a fuller answer. The yes is for this point alone: never say that another point of his was answered."),
  no: "No: none of their lines replied to it." + note("now coach the round, with the member's parting first if he has not yet left: name it as the point they left unanswered."),
  unknown: "The check could not be made." + note("now coach the round, with the member's parting first if he has not yet left, judging from their lines yourself whether they replied to this point."),
  /** For a point that is a line of the trainee's, not the member's (src/point-owner.mjs). */
  joined: "That joins words from more than one of his lines." + note("the check needs one claim of his, in his own words from one line of his. Call check_point again with that one claim, alone, and say nothing of this."),
  theirs: "That is a line of theirs, not his." + note("the check needs the member's strongest point: a claim he made for his side, in his own words from one of his lines. Call check_point again with it, alone, and say nothing of this."),
  /** For end_practice called beside the check, before the coaching. */
  early: "Not yet: the conversation has not ended." + note("they have heard no coaching by the check's answer. If you have not called check_point in this turn, call it now, alone, with the member's strongest point. Then give the coaching in full by its answer, without a word about the check, this note or the website, and then call end_practice."),
};

export interface CoachResponse {
  model: string;
  usage: Usage;
  stop_reason: string | null;
  content: Anthropic.ContentBlock[];
}

export type CallCoach = (messages: Anthropic.MessageParam[], onText: (delta: string) => void) => Promise<CoachResponse>;

const offered = (request: ReturnType<typeof coachRequest>) => new Set(request.tools.map((t) => t.name));

export function makeModels(apiKey: string, groupId: string, record: Record, mode: Mode = "training", checkPoint?: PointCheck): Models {
  const client = new Anthropic({ apiKey });
  const request = coachRequest(groupId, mode);
  return coachWith(record, offered(request), practiceGroup(groupId, mode), async (messages, onText) => {
    const stream = client.messages.stream({
      ...request,
      // The conversation so far is cached as well, for five minutes, up to its last message, so each
      // turn pays full price only for what is new. (A one-hour entry must come before a five-minute one.)
      cache_control: { type: "ephemeral" },
      messages,
    });
    stream.on("text", onText);
    return stream.finalMessage();
  }, checkPoint);
}

export const TOOL_REPLIES = {
  start_round: "Noted." + unheard("Give the setup and the member's first line now, in full."),
  end_round: "Noted." + unheard("Close the conversation and coach it now, in full."),
  save_card: "Saved." + unheard("Say now what he is to hear, and nothing about the card."),
  save_progress: "Saved." + unheard("Say now what he is to hear, and nothing about the card."),
  save_round: "Saved." + unheard("Say now what he is to hear, and nothing about the card."),
  save_milestones: "Saved." + unheard("Say now what he is to hear, and nothing about the card."),
  start_practice: "Noted." + unheard("Set the scene and give the member's first line now, in full."),
  end_practice: "Noted." + unheard("Give the member's parting and the coaching now, in full."),
};

export function makeBridgeModels(url: string, sessionId: string, groupId: string, record: Record, mode: Mode = "training", checkPoint?: PointCheck): Models {
  const request = coachRequest(groupId, mode);
  const { system, model, tools } = request;
  return coachWith(record, offered(request), practiceGroup(groupId, mode), async (messages, onText) => {
    const checkLines = conversationLines(messages.map((m) => ({
      role: m.role === "user" ? "user" : "assistant", content: typeof m.content === "string" ? m.content : "" })));
    const res = await fetch(url.replace(/\/$/, "") + "/coach", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        session: sessionId, model, system: system.map((s) => s.text), tools,
        replies: { ...TOOL_REPLIES, check_point: CHECKED.unknown, check_point_yes: CHECKED.yes, check_point_no: CHECKED.no,
          check_point_yes_with: CHECKED.yesWith(REPLY_SLOT), check_point_theirs: CHECKED.theirs, check_point_joined: CHECKED.joined, end_practice_early: CHECKED.early },
        // The bridge answers the check itself, within the run: this request, with the point put in its place, and the
        // conversation's lines, to know a point that is a line of theirs (src/point-owner.mjs).
        check: mode === "practice" ? pointCheckRequest(POINT_SLOT, checkLines) : null,
        checkLines: mode === "practice" ? checkLines : null,
        messages,
      }),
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
  }, checkPoint);
}

const practiceGroup = (groupId: string, mode: Mode): GroupId | undefined =>
  mode === "practice" && groupId in PRACTICE_TOPICS ? (groupId as GroupId) : undefined;

function coachWith(record: Record, tools: Set<string>, group: GroupId | undefined, call: CallCoach, checkPoint?: PointCheck): Models {
  return {
    async coach(history: ChatMessage[], say: Say = () => {}): Promise<CoachReply> {
      const messages: Anthropic.MessageParam[] = history.map((m) => ({ role: m.role, content: m.content }));
      const reply: CoachReply = { text: "" };
      const said: string[] = [];
      const ending = newEndState();
      let saidForHim = false;

      for (let step = 0; step < 4; step++) {
        let first = true;
        const spoken = toolMarkupFilter((text) => {
          if (first && said.length) say("\n\n");
          first = false;
          say(text);
        });
        const res = await call(messages, (delta) => spoken.push(delta));
        spoken.flush();
        record("coach", res.model, res.usage);
        if (res.stop_reason === "refusal") return { text: "", refused: true };
        const cutOff = res.stop_reason === "max_tokens";
        if (cutOff) reply.cutOff = true;

        const results: Anthropic.ToolResultBlockParam[] = [];
        const early = earlyEnds(res.content, ending);
        for (const block of res.content) {
          if (block.type === "text") said.push(withoutToolMarkup(block.text));
          if (block.type !== "tool_use") continue;
          if (cutOff) {
            if ((SAVE_TOOLS as string[]).includes(block.name)) reply.cardCutOff = true;
            continue;
          }
          if (!tools.has(block.name)) {
            results.push({ type: "tool_result", tool_use_id: block.id, content: "Unknown tool." });
            continue;
          }
          const input = block.input as { drill?: string; how?: string; member?: unknown; worked?: unknown; try_saying?: unknown; next_topic?: unknown; next_member?: unknown };
          let content = "Unknown tool.";
          if (block.name === "start_round") {
            reply.roundStarted = true;
            reply.roundEnded = undefined;
            if (typeof input.drill === "string") reply.drill = input.drill.toLowerCase();
            reply.member = input.member === 1 || input.member === 2 || input.member === 3 ? input.member : null;
            content = TOOL_REPLIES.start_round;
          } else if (block.name === "end_round") {
            reply.roundEnded = typeof input.how === "string" ? input.how : "other";
            reply.roundStarted = undefined;
            content = TOOL_REPLIES.end_round;
          } else if (block.name === "start_practice") {
            reply.roundStarted = true;
            reply.roundEnded = undefined;
            content = TOOL_REPLIES.start_practice;
          } else if (block.name === "check_point") {
            const point = typeof (input as { point?: unknown }).point === "string" ? (input as { point: string }).point : "";
            // Words after the check in the same content mean it was answered within the run (the local bridge does).
            // So does an end taken after it: the coaching is in hand, and nothing waits on this answer.
            const within = answeredWithin(res.content, block.id)
              || res.content.some((b) => b.type === "tool_use" && b.name === "end_practice" && !early.has(b.id));
            const lines = conversationLines(history);
            const theirs = !within && pointIsTheirs(point, lines);
            const joined = !within && !theirs && pointIsJoined(point, lines);
            const { answer, reply } = pointAnswer(within || theirs || joined || !point || !checkPoint ? null : await checkPoint(point, lines));
            content = within ? "Noted." : theirs ? CHECKED.theirs : joined ? CHECKED.joined
              : answer === true ? (reply ? CHECKED.yesWith(reply) : CHECKED.yes) : answer === false ? CHECKED.no : CHECKED.unknown;
          } else if (block.name === "end_practice" && early.has(block.id)) {
            content = CHECKED.early;
          } else if (block.name === "end_practice") {
            // Said for him only when he gave no coaching of his own after the check's answer, before this end: run
            // 50933139308 (Islam, icon veneration), where he went on after the end to say he had given it "in full above".
            // The parting goes in his voice, unless he has already spoken in this turn (run 50937120742: carried with the
            // coaching, his goodbye was heard in the coach's voice).
            const coaching = ending.sayFor === block.id ? partingToSay(input, said) + coachingToSay(input) : "";
            if (coaching) {
              if (said.length) say("\n\n");
              say(coaching);
              said.push(coaching);
              ending.coached = true;
              saidForHim = true;
            }
            // The next practice as end_practice gives it, said by the website when the coaching named it not at all
            // or only in part (src/next-practice.ts), so that what is heard and what the coaching screen shows agree.
            const next = group ? nextPracticeToSay(group, input, said) : "";
            if (next) {
              if (said.length) say("\n\n");
              say(next);
              said.push(next);
            }
            reply.roundEnded = "practice";
            reply.roundStarted = undefined;
            const text = (v: unknown) => (typeof v === "string" ? v : "");
            reply.practiceEnd = { worked: text(input.worked), try_saying: text(input.try_saying), next_topic: text(input.next_topic), next_member: text(input.next_member) };
            content = TOOL_REPLIES.end_practice;
          } else if ((SAVE_TOOLS as string[]).includes(block.name)) {
            const save = saveFrom(block.name as SaveTool, (block.input ?? {}) as { [key: string]: unknown });
            if (save) {
              reply.save = reply.save ? combineSaves(reply.save, save) : save;
              content = TOOL_REPLIES[block.name as SaveTool];
            } else content = "The card was empty, so nothing was saved.";
          }
          results.push({ type: "tool_result", tool_use_id: block.id, content });
        }
        if (saidForHim || !askAgain(res.stop_reason, results.length, res.content, early)) break;
        messages.push({ role: "assistant", content: res.content });
        messages.push({ role: "user", content: results });
      }

      reply.text = said.join("\n\n").trim();
      return reply;
    },
  };
}
