import type { GroupId } from "./card";
import { nextPractice } from "./practice";
import { isHers } from "./ending-parts.mjs";
import type { Asked, Claim, EndInput, Outcome } from "./ending-parts.mjs";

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
  told: Outcome | null;
  /** Her words that came next after his claim. */
  nextWords: string;
  /** Her line that moved him, and his words straight after it; "" when none moved him or the pair was left out. */
  moved?: string;
  movedThen?: string;
  answer: string;
  /** The verses an answer of the coach's own rests on, each said in the Berean Standard Bible's words from the site's list. */
  verses?: { ref: string; text: string }[];
  trySaying: string;
  worked: string;
  next: { topic: string; member: string } | null;
};

const text = (v: unknown) => (typeof v === "string" ? v.replace(/<\/?member>/g, "").replace(/\s+/g, " ").trim() : "");

/** Words said as a quote, with the mark that ends the sentence inside it. */
function quoted(words: string): string {
  let w = words.replace(/^["'“”‘’\s]+|["'“”‘’\s]+$/g, "").replace(/[,;:]+$/, "");
  // A quote within it that opened or closed at its edge lost that mark: give it back.
  if ((w.match(/["“”]/g) ?? []).length % 2) w = /["”]\s*$/.test(words) ? `${w}"` : `"${w}`;
  w = w.replace(/["“”]/g, "'");
  return /[.?!]'?$/.test(w) ? `"${w}"` : `"${w}."`;
}

/** A quote of the trainee as it is spoken (blueprint #511, D2, C11): without "um", "uh", "er", "erm", "ah" and "hmm",
 *  and with "the", "a", "to", "and" or "of" said once where it ran twice with no comma between. Every other word
 *  stays, so "Truly, truly" is spoken whole. The check that the words are hers reads them as she said them
 *  (src/ending-parts.mjs, isHers), before this. */
export function cleanQuote(words: string): string {
  return words
    .replace(/(^|[.?!]["')]*\s+)?\b(?:um|uh|erm|er|ah|hmm)\b[,.\u2026]*\s*([a-z]?)/gi, (_m, pre: string | undefined, next: string) => (pre ?? "") + (pre !== undefined ? next.toUpperCase() : next))
    .replace(/\s+([,.?!;:])/g, "$1")
    .replace(/\b(the|a|to|and|of)(?:\s+\1\b)+/gi, "$1")
    .trim();
}

const sentence = (words: string) => (/[.?!]["'”’]?$/.test(words) ? words : words + ".");

/** The kind of member as a person says it aloud, with its article: "Street apologist (dawah)" is "a street apologist",
 *  and "Orthodox outreach (Aish)" is "someone from an Orthodox Jewish outreach group", never "with an Orthodox outreach"
 *  (blueprint #511, C7). A kind with no entry here is said as its name, in lower case, less any bracket. */
const SAID_AS: Record<string, string> = {
  "Shia (Twelver)": "a Twelver Shia Muslim",
  "Quran-only": "a Muslim who follows the Qur'an alone",
  "Ahmadi": "an Ahmadi",
  "Fading Witness": "a fading Witness",
  "Secular Jew": "a secular Jew",
  "Traditional Jew": "a traditional Jew",
  "Haredi on the street": "a Haredi Jew on the street",
  "Orthodox outreach (Aish)": "someone from an Orthodox Jewish outreach group",
  "Raised Orthodox, now atheist": "someone raised Orthodox who is now an atheist",
  "Ex-Christian": "a former Christian",
  "Scientist-materialist": "a scientist who holds that only matter is real",
  "Spiritual but not religious": "someone who is spiritual but not religious",
  "Cradle Orthodox": "a cradle Orthodox Christian",
  "Cradle Catholic": "a cradle Catholic",
  "Eastern Catholic": "an Eastern Catholic",
  "Anglo-Catholic": "an Anglo-Catholic",
  "Oriental Orthodox": "an Oriental Orthodox Christian",
  "Ex-member, done with religion": "a former member who is done with religion",
  "Ex-Witness, done with religion": "a former Witness who is done with religion",
  "Everyday Hindu": "an everyday Hindu",
  "Devotee": "a Hindu devotee",
  "Vedanta student": "a student of Vedanta",
  "Hare Krishna": "a Hare Krishna devotee",
  "Critic of conversion": "a Hindu critic of conversion",
  "Worried student": "a worried Hindu student",
};
const spokenKind = (member: string) => {
  const given = SAID_AS[member];
  if (given) return given;
  const kind = member.replace(/\s*\([^)]*\)/g, "").trim();
  const plain = kind.charAt(0).toLowerCase() + kind.slice(1);
  return `${/^[aeiou]/i.test(plain) ? "an" : "a"} ${plain}`;
};

/** The words around the checked parts, two or three wordings of each, so that one ending does not sound like the
 *  last one read from a form (the owner's coordinator, Dec 22, 2026: every ending shared the same frames). The site
 *  picks one of each by the ending's own parts, so the same ending is always said the same way. */
export const WORDINGS = {
  moved: [(q: string) => `What moved him was when you said, ${q}`, (q: string) => `He was moved when you said, ${q}`],
  movedThen: [(q: string) => `Right after, he said, ${q}`, (q: string) => `Straight after that, he said, ${q}`],
  worked: [(q: string) => `One thing you said that worked well was, ${q}`, (q: string) => `Something that worked well was when you said, ${q}`, (q: string) => `A line of yours that worked well was, ${q}`],
  toWorkOn: [(q: string) => `Here's the one thing to work on. He said, ${q}`, (q: string) => `There's one thing to work on. He said, ${q}`],
  claim: [(q: string) => `One claim he made was, ${q}`, (q: string) => `He made this claim. He said, ${q}`],
  nextWords: [(q: string) => `Your next words were, ${q}`, (q: string) => `What you said next was, ${q}`],
  left: [() => "Here's what you left out.", () => "This is what you left out."],
  ready: [() => "Here's one answer to have ready.", () => "This is a good answer to have ready."],
  verse: [(r: string, q: string) => `${r} says, ${q}`, (r: string, q: string) => `Here is ${r}. ${q}`],
  trySaying: [(q: string) => `Next time, you could try saying, ${q}`, (q: string) => `Next time, try something like, ${q}`],
  // The second try at the stalled moment (blueprint #511, D3, D6): the invitation, said before the member's line is said
  // again; then, once the try is made or skipped, the trainee's own words quoted back and the line to compare. A miss is
  // never called a failure, and a hit is never called right: the compare line is given the same way for both.
  again: [() => "Now try that moment once more. Here it is again.", () => "Let's try that moment once more. He says it again."],
  youSaid: [(q: string) => `You said, ${q}`, (q: string) => `Here is what you said, ${q}`],
  compare: [(q: string) => `Here is a line to compare with yours, ${q}`, (q: string) => `Compare it with this line, ${q}`],
  goodWay: [(q: string) => `A good way to say it is, ${q}`, (q: string) => `Here is a good way to say it, ${q}`],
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

/** Whether the ending gives her better words to try: only when it tells her what she left out. When the check is
 *  unsure, one of her lines may already give the answer, and "Next time, try saying" would tell her to say what she said
 *  (release run 51334558064, Jewish people: she had asked of Numbers 23:19 whether it rules out God appearing as a man,
 *  and the ending told her to try nearly that question). Statement 7 of rounds/practice-sample.md gives the better words
 *  to what she left out alone, and the answer to have ready says nothing of her (the owner, Dec 22, 2026). */
export const saysTry = (told: EndingParts["told"]) => told === "left";

const sayer = (pick: Pick) => <F extends Frame>(frame: F, ...args: string[]) => {
  const ways = WORDINGS[frame] as ((...a: string[]) => string)[];
  return ways[pick(frame, ways.length) % ways.length](...args);
};

const COACH_HERE = "Coach here.";
/** The coaching's first words: what moved him, or a line of hers that worked. They rest on what code has checked alone,
 *  so they can be said while the search for the answer in her lines still runs. */
function opening(parts: EndingParts, pick: Pick): string {
  const say = sayer(pick);
  if (parts.moved && parts.movedThen) return [COACH_HERE, say("moved", quoted(cleanQuote(parts.moved))), say("movedThen", quoted(parts.movedThen))].join(" ");
  return parts.worked ? `${COACH_HERE} ${say("worked", quoted(cleanQuote(parts.worked)))}` : COACH_HERE;
}

/** The coaching, in the coach's voice, as plain spoken sentences in one line: a line of hers that worked, one claim of
 *  his with what she left out, or its answer to have ready, and the next practice (the owner approved its shape and the
 *  cases, Dec 22, 2026: "Build both"). */
export function coaching(parts: EndingParts, pick: Pick = pickBy(parts), again = false): string {
  const say = sayer(pick);
  const out = [opening(parts, pick)];
  const told = parts.claim ? parts.told : null;
  if (told) out.push(say(told === "left" ? "toWorkOn" : "claim", quoted(parts.claim)));
  if (told === "left") {
    if (parts.nextWords && !sameLine(parts.nextWords, parts.worked)) out.push(say("nextWords", quoted(cleanQuote(parts.nextWords))));
    out.push(say("left"), sentence(parts.answer));
  }
  if (told === "unsure" && parts.answer) {
    out.push(say("ready"), sentence(parts.answer));
    for (const verse of parts.verses ?? []) out.push(say("verse", verse.ref, quoted(verse.text)));
  }
  // With a second try offered, the line to say and the next practice come after the try (tryFinish).
  if (again) {
    out.push(say("again"));
    return out.join(" ");
  }
  if (saysTry(told) && parts.trySaying) out.push(say("trySaying", quoted(parts.trySaying)));
  if (parts.next) {
    out.push(say("next", parts.next.topic, spokenKind(parts.next.member)));
  }
  return out.join(" ");
}

/** His answer to her last words, when he gave one that code took (src/ending-parts.mjs), and the website's own goodbye,
 *  in his marks: said as soon as the answer is taken, before any of the coaching is known (blueprint #511, C12). The
 *  goodbye is picked by his answer alone, so that it is the same whenever it is said. */
export function memberSays(reply: string): string {
  const said = text(reply);
  const goodbye = WORDINGS.goodbye[pickBy({ claim: "", told: null, nextWords: "", answer: "", trySaying: said, moved: "", movedThen: "", worked: "", next: null })("goodbye", WORDINGS.goodbye.length)]();
  return `<member>${/\p{L}/u.test(said) ? sentence(said) + " " : ""}${goodbye}</member>`;
}

/** What the second try rests on, kept in the session between the ending and the try (blueprint #511, D3, D6): the
 *  member's line to say again, the answer the search looks for, the line to compare, what worked, and the next practice. */
export interface SecondTry {
  quote: string;
  answer: string;
  line: string;
  worked: string;
  next_topic: string;
  next_member: string;
}

/** The second try an ending offers, from the parts it holds: only when it gives an answer and a line to say. */
export function secondTryOf(ended: Ended): SecondTry | null {
  const claim = ended.claim;
  if (!claim || !text(claim.answer) || !text(claim.trySaying) || !text(claim.quote)) return null;
  return { quote: text(claim.quote), answer: text(claim.answer), line: text(claim.trySaying), worked: text(ended.end.worked),
    next_topic: text(ended.end.next_topic), next_member: text(ended.end.next_member) };
}

const partsOf = (group: GroupId, ended: Ended): EndingParts => {
  const next = nextPractice(group, String(ended.end.next_topic ?? ""), String(ended.end.next_member ?? ""));
  return {
    claim: text(ended.claim?.quote),
    told: ended.claim ? ended.outcome ?? "unsure" : null,
    nextWords: text(ended.claim?.next),
    moved: text(ended.claim?.moved),
    movedThen: text(ended.claim?.movedThen),
    answer: text(ended.claim?.answer),
    verses: (ended.claim?.verses ?? []).map((v) => ({ ref: text(v.ref), text: text(v.text) })),
    trySaying: text(ended.claim?.trySaying),
    worked: text(ended.end.worked),
    next: next && { topic: next.topic_name, member: next.member },
  };
};

/** The words that begin coachingToSay whatever the search finds, or "" when they would say nothing of her. */
export function openingToSay(group: GroupId, claim: Claim | null, end: Ended["end"]): string {
  const parts = partsOf(group, { claim, outcome: null, end });
  const words = opening(parts, pickBy(parts));
  return words === COACH_HERE ? "" : words;
}

/** The ending as the website says it, in two parts: his answer and goodbye (memberSays), then the coaching, from the
 *  parts the coach handed over. With again, the coaching ends in the invitation to try the moment once more, and the
 *  member says his line again, in his marks. */
export function coachingToSay(group: GroupId, ended: Ended, again: SecondTry | null = null): string {
  const words = coaching(partsOf(group, ended), undefined, Boolean(again));
  return again ? `${words} <member>${sentence(again.quote)}</member>` : words;
}

/** The words of her try that the search found, when it found them in both askings and they are hers, said as she said
 *  them but for her stumbles (cleanQuote); "" otherwise, which is also what a skip gives. */
function foundIn(tried: string, asked: Asked): string {
  const lines = [`Trainee: ${tried}`];
  const hers = (found: Asked[number]) => Array.isArray(found) && found.length > 0 && found.every((w) => isHers(w, lines));
  return asked.length >= 2 && asked.every(hers) ? cleanQuote(asked[0]![0]) : "";
}

/** What the website says once the second try is made (tried: her words, and what the search found of them in two askings)
 *  or skipped (no tried): her own words quoted back when the search found the answer in them, then the line to compare,
 *  and the next practice. It never says the try was right, and never that it failed (blueprint #511, C26, C28). */
export function tryFinish(group: GroupId, second: SecondTry, tried?: { said: string; asked: Asked }): string {
  const pick = pickBy({ claim: second.quote, told: null, nextWords: "", answer: "", trySaying: second.line, worked: second.worked, next: null });
  const say = sayer(pick);
  const hers = tried ? foundIn(tried.said, tried.asked) : "";
  const out = [COACH_HERE];
  if (hers) out.push(say("youSaid", quoted(hers)), say("compare", quoted(second.line)));
  else out.push(say("goodWay", quoted(second.line)));
  const next = nextPractice(group, second.next_topic, second.next_member);
  if (next) out.push(say("next", next.topic_name, spokenKind(next.member)));
  return out.join(" ");
}

/** The whole ending as the website says it: his marks, his answer and goodbye, then the coaching. */
export const endingToSay = (group: GroupId, ended: Ended) => `${memberSays(text(ended.end.reply_to_them))} ${coachingToSay(group, ended)}`;

/** The better words the ending said, for the page to show; "" when it said none. */
export const triedWords = (ended: Ended, again: SecondTry | null = null) =>
  again ? again.line : ended.claim && saysTry(ended.outcome ?? "unsure") ? text(ended.claim.trySaying) : "";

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
