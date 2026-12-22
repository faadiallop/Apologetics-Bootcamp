import type { GroupId } from "./card";
import { nextPractice } from "./practice";
import type { Claim, EndInput, Outcome } from "./ending-parts.mjs";

// The ending of a practice, said by the website from the parts the coach hands over in end_practice, each checked in
// code first (src/ending-parts.mjs). The coach says nothing in its own voice in that turn: when it spoke the ending
// itself, it misquoted her, left out parts, named a wrong next practice and spoke of its own working (12 of the 21
// failed practice tries before this). The sentences are written here, once, as one person speaking.

/** What the website needs to say the ending: the claim taken, what the check found of her answer to it
 *  (src/ending-parts.mjs, outcomeOf), and the end as judged. */
export type Ended = { claim: Claim | null; outcome: Outcome | null; end: EndInput & { worked: string; reply_to_them?: string } };

export type EndingParts = {
  claim: string;
  /** What she is told of the claim; null when the ending names none. */
  told: Outcome["kind"] | null;
  /** Her line that gives the answer, when the check found one. */
  hers: string;
  /** Her words that came next after his claim. */
  nextWords: string;
  answer: string;
  trySaying: string;
  worked: string;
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
  worked: [(q: string) => `One thing you said that worked well was, ${q}`, (q: string) => `Something that worked well was when you said, ${q}`, (q: string) => `A line of yours that worked well was, ${q}`],
  alsoWorked: [(q: string) => `Something else that worked well was, ${q}`, (q: string) => `Another line of yours that worked well was, ${q}`],
  toWorkOn: [(q: string) => `Here's the one thing to work on. He said, ${q}`, (q: string) => `There's one thing to work on. He said, ${q}`],
  claim: [(q: string) => `One claim he made was, ${q}`, (q: string) => `He made this claim. He said, ${q}`],
  nextWords: [(q: string) => `Your next words were, ${q}`, (q: string) => `What you said next was, ${q}`],
  left: [() => "Here's what you left out.", () => "This is what you left out."],
  earlier: [(q: string) => `You already had an answer to that. Earlier, you said, ${q} That was the moment to bring it back.`, (q: string) => `You had an answer to that already. Before then, you said, ${q} That was the time to bring it back.`],
  met: [(q: string) => `You met it when you said, ${q}`, (q: string) => `You answered that when you said, ${q}`],
  hinted: [(q: string) => `After your time-out, you met it when you said, ${q}`, (q: string) => `After your time-out, you answered that when you said, ${q}`],
  full: [() => "Here's the full answer, so you have it.", () => "Here's the whole answer, to keep ready."],
  ready: [() => "Here's one answer to have ready.", () => "This is a good answer to have ready."],
  trySaying: [(q: string) => `Next time, you could try saying, ${q}`, (q: string) => `Next time, try something like, ${q}`],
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
  const seed = `${parts.claim}|${parts.worked}|${parts.trySaying}`;
  return (frame, count) => {
    let h = 0;
    for (const ch of `${seed}|${frame}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return h % count;
  };
}

const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Whether one line quoted from her holds the other, so that it is said once. */
const sameLine = (a: string, b: string) => !!flat(a) && !!flat(b) && (flat(a).includes(flat(b)) || flat(b).includes(flat(a)));

/** Whether better words to try are said: not when she met his claim, since then nothing is found to fix. */
export const saysTry = (told: EndingParts["told"]) => told === "left" || told === "earlier" || told === "unsure";

/** The coaching, in the coach's voice, as plain spoken sentences in one line: a line of hers that worked, one claim of
 *  his with what she left out, or that she met it, and the next practice (the owner approved its shape and the
 *  cases, Dec 22, 2026: "Build both"). */
export function coaching(parts: EndingParts, pick: Pick = pickBy(parts)): string {
  const say = <F extends Frame>(frame: F, ...args: string[]) => {
    const ways = WORDINGS[frame] as ((...a: string[]) => string)[];
    return ways[pick(frame, ways.length) % ways.length](...args);
  };
  const out = ["Coach here."];
  const told = parts.claim ? parts.told : null;
  const met = told === "met" || told === "hinted";
  // A line of hers is said once: her answer to him, or the line that worked, or her next words.
  const worked = parts.worked && !sameLine(parts.worked, parts.hers) ? parts.worked : "";
  if (worked && !met) out.push(say("worked", quoted(worked)));
  if (told) out.push(say(met || told === "unsure" ? "claim" : "toWorkOn", quoted(parts.claim)));
  // She hears the answer in full even when she met his claim, so that a check that was wrong about her leaves her with
  // it all the same (the owner, Dec 22, 2026).
  if (met) out.push(say(told, quoted(parts.hers)), say("full"), sentence(parts.answer));
  if (told === "earlier") out.push(say("earlier", quoted(parts.hers)), sentence(parts.answer));
  if (told === "left") {
    if (parts.nextWords && !sameLine(parts.nextWords, worked)) out.push(say("nextWords", quoted(parts.nextWords)));
    out.push(say("left"), sentence(parts.answer));
  }
  if (told === "unsure") out.push(say("ready"), sentence(parts.answer));
  if (worked && met) out.push(say("alsoWorked", quoted(worked)));
  if (saysTry(told) && parts.trySaying) out.push(say("trySaying", quoted(parts.trySaying)));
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
    claim: text(ended.claim?.quote),
    told: ended.claim ? ended.outcome?.kind ?? "unsure" : null,
    hers: text(ended.outcome?.words),
    nextWords: text(ended.claim?.next),
    answer: text(ended.claim?.answer),
    trySaying: text(ended.claim?.trySaying),
    worked: text(ended.end.worked),
    next: next && { topic: next.topic_name, member: next.member },
  };
  const goodbye = WORDINGS.goodbye[pickBy(parts)("goodbye", WORDINGS.goodbye.length)]();
  return `<member>${/\p{L}/u.test(reply) ? sentence(reply) + " " : ""}${goodbye}</member> ` + coaching(parts);
}

/** The better words the ending said, for the page to show; "" when it said none. */
export const triedWords = (ended: Ended) => (ended.claim && saysTry(ended.outcome?.kind ?? "unsure") ? text(ended.claim.trySaying) : "");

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
