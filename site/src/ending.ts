import type { GroupId } from "./card";
import { nextPractice } from "./practice";
import type { EndInput } from "./ending-parts.mjs";

// The ending of a practice, said by the website from the parts the coach hands over in end_practice, each checked in
// code first (src/ending-parts.mjs). The coach says nothing in its own voice in that turn: when it spoke the ending
// itself, it misquoted her, left out parts, named a wrong next practice and spoke of its own working (12 of the 21
// failed practice tries before this). The sentences are written here, once, as one person speaking.

/** What the website needs to say the ending: the point's place and the check's answer, and the end as judged. */
export type Ended = { point: string; answer: boolean | null; reply: string | null; end: EndInput & { worked: string; reply_to_them?: string } };

export type EndingParts = {
  point: string;
  answered: boolean | null;
  reply: string | null;
  answer: string;
  worked: string;
  trySaying: string;
  next: { topic: string; member: string } | null;
};

const text = (v: unknown) => (typeof v === "string" ? v.replace(/<\/?member>/g, "").replace(/\s+/g, " ").trim() : "");

/** Words said as a quote, with the mark that ends the sentence inside it. */
function quoted(words: string): string {
  const w = words.replace(/^["'“”‘’\s]+|["'“”‘’\s]+$/g, "").replace(/[,;:]+$/, "").replace(/["“”]/g, "'");
  return /[.?!]$/.test(w) ? `"${w}"` : `"${w}."`;
}

const sentence = (words: string) => (/[.?!]["'”’]?$/.test(words) ? words : words + ".");

/** The kind of member as said aloud: "Street apologist (dawah)" is said "street apologist". */
const spokenKind = (member: string) => member.replace(/\s*\([^)]*\)/g, "").trim();

/** The words around the checked parts, two or three wordings of each, so that one ending does not sound like the
 *  last one read from a form (the owner's coordinator, Dec 22, 2026: every ending shared the same frames). The site
 *  picks one of each by the ending's own parts, so the same ending is always said the same way. */
export const WORDINGS = {
  point: [(q: string) => `His strongest point was when he said, ${q}`, (q: string) => `The strongest thing he said was ${q}`, (q: string) => `His best point came when he said, ${q}`],
  answered: [(q: string) => `You answered it when you said, ${q}`, (q: string) => `You took it on when you said, ${q}`, (q: string) => `You did answer it, when you said, ${q}`],
  answeredWell: [(q: string) => `You answered it well when you said, ${q}`, (q: string) => `You took it on well when you said, ${q}`],
  answeredPlain: [() => "You answered it.", () => "You did answer it."],
  unanswered: [() => "You left that one unanswered.", () => "That one went unanswered.", () => "You didn't get to answer that one."],
  fuller: [() => "Here's a fuller answer.", () => "Here's more you could say to it.", () => "A fuller answer goes like this."],
  christian: [() => "Here's what Christians say to it.", () => "Here's how Christians answer it.", () => "Christians answer it this way."],
  christianNoPoint: [() => "Here's what Christians say to his strongest point.", () => "Here's how Christians answer his strongest point."],
  worked: [(q: string) => `One thing you said that worked well was ${q}`, (q: string) => `Something that worked well was when you said, ${q}`, (q: string) => `A line of yours that worked was ${q}`],
  trySaying: [(q: string) => `Next time, you could try saying, ${q}`, (q: string) => `Next time, try something like, ${q}`, (q: string) => `You might also try saying, ${q}`],
  // His goodbye, said by the website in his voice, in place of one the coach wrote (the owner, Dec 22, 2026): lines that
  // fit any place and hour, since a goodbye the coach wrote thanked a fellow guest for the dinner, left a cart he was
  // standing at, and came out garbled once his name was taken out.
  goodbye: [() => "I'll leave it there for today. Thank you for talking with me. Take care.", () => "Let's leave it there for now. Thanks for the talk. Take care.", () => "That's all I have for today. Thank you for talking it over with me. Take care."],
  next: [(t: string, k: string) => `For your next practice, try "${t}" with ${k}.`, (t: string, k: string) => `Next, try practicing "${t}" with ${k}.`, (t: string, k: string) => `A good next practice would be "${t}" with ${k}.`],
};

export type Frame = keyof typeof WORDINGS;
/** Which wording of a frame to say, by its place in WORDINGS. */
export type Pick = (frame: Frame, count: number) => number;

/** The wordings picked by the ending's own parts: the same parts, the same words. */
export function pickBy(parts: EndingParts): Pick {
  const seed = `${parts.point}|${parts.worked}|${parts.trySaying}`;
  return (frame, count) => {
    let h = 0;
    for (const ch of `${seed}|${frame}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return h % count;
  };
}

/** The coaching, in the coach's voice, as plain spoken sentences in one line. */
export function coaching(parts: EndingParts, pick: Pick = pickBy(parts)): string {
  const say = <F extends Frame>(frame: F, ...args: string[]) => {
    const ways = WORDINGS[frame] as ((...a: string[]) => string)[];
    return ways[pick(frame, ways.length) % ways.length](...args);
  };
  const out = ["Coach here."];
  // When the line that worked is her answer to his point, it is said once.
  const flat = (s: string | null) => (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const same = parts.answered === true && !!parts.reply && !!parts.worked &&
    (flat(parts.reply).includes(flat(parts.worked)) || flat(parts.worked).includes(flat(parts.reply)));
  if (parts.point) {
    out.push(say("point", quoted(parts.point)));
    if (parts.answered === true) out.push(parts.reply ? say(same ? "answeredWell" : "answered", quoted(parts.reply)) : say("answeredPlain"));
    if (parts.answered === false) out.push(say("unanswered"));
  }
  if (parts.answer) out.push(say(!parts.point ? "christianNoPoint" : parts.answered === true ? "fuller" : "christian"), sentence(parts.answer));
  if (parts.worked && !same) out.push(say("worked", quoted(parts.worked)));
  if (parts.trySaying) out.push(say("trySaying", quoted(parts.trySaying)));
  if (parts.next) {
    const kind = spokenKind(parts.next.member);
    out.push(say("next", parts.next.topic, `${/^[aeiou]/i.test(kind) ? "an" : "a"} ${kind}`));
  }
  return out.join(" ");
}

/** The whole ending as the website says it: in his marks, his answer to her last words, when he gave one that code
 *  took (src/ending-parts.mjs), and the website's own goodbye; then the coaching. */
export function endingToSay(group: GroupId, ended: Ended): string {
  const reply = text(ended.end.reply_to_them);
  const next = nextPractice(group, String(ended.end.next_topic ?? ""), String(ended.end.next_member ?? ""));
  const parts = {
    point: ended.point,
    answered: ended.answer,
    reply: ended.reply,
    answer: text(ended.end.answer),
    worked: text(ended.end.worked),
    trySaying: text(ended.end.try_saying),
    next: next && { topic: next.topic_name, member: next.member },
  };
  const goodbye = WORDINGS.goodbye[pickBy(parts)("goodbye", WORDINGS.goodbye.length)]();
  return `<member>${/\p{L}/u.test(reply) ? sentence(reply) + " " : ""}${goodbye}</member> ` + coaching(parts);
}

/** The coach's words in a practice turn, passed on as they stream while they are the member's (inside his marks),
 *  and held from the coach's first words outside them, with the space before them, until the call ends, since only
 *  then is it known whether the call ends the practice: end(true) says what was held, end(false) drops it. */
export function heldWords(emit: (text: string) => void) {
  const OPEN = "<member>", CLOSE = "</member>";
  let inside = false, live = true, pending = "", tail = "", held = "";
  return {
    push(delta: string) {
      if (!live) { held += delta; return; }
      let out = "";
      for (let i = 0; i < delta.length && live; i++) {
        const ch = delta[i];
        if (inside) {
          out += ch;
          tail = (tail + ch).slice(-CLOSE.length);
          if (tail === CLOSE) inside = false;
          continue;
        }
        pending += ch;
        const tag = pending.trimStart();
        if (tag === OPEN) { out += pending; pending = ""; inside = true; tail = ""; }
        else if (tag && !OPEN.startsWith(tag)) { live = false; held = pending + delta.slice(i + 1); pending = ""; }
      }
      if (out) emit(out);
    },
    end(say: boolean) {
      if (say) emit(pending + held);
      pending = held = "";
    },
  };
}
