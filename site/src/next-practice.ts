import type { GroupId } from "./card";
import { nextPractice } from "./practice";

// The next practice, said by the website when the coaching does not name it. end_practice carries the next topic and
// kind of member as fixed choices, and the coaching screen shows them; replay of 51082645721/islam-first-try.json
// (run 51109589359) said only "the same topic with a tougher kind of member", so what was heard and what was shown
// did not agree. The website then names both, in the coach's voice, once the coaching has been said.

const STOP = new Set(["the", "and", "was", "did", "does", "can", "are", "who", "what", "why", "how", "too", "you", "his", "for", "not", "say", "has", "have"]);
const wordsOf = (text: string) => text.toLowerCase().replace(/<member>[\s\S]*?(<\/member>|$)/g, " ").match(/[\p{L}\p{N}']+/gu) ?? [];

/** Whether each word that matters in name begins a word of what was said ("confirm" in "confirms"). */
function names(said: string[], name: string): boolean {
  const heard = said.flatMap(wordsOf);
  const wanted = wordsOf(name).filter((w) => w.length >= 3 && !STOP.has(w));
  return wanted.length > 0 && wanted.every((w) => heard.some((h) => h.startsWith(w.replace(/'s$/, ""))));
}

/** The member's kind as said aloud: "Street apologist (dawah)" is said "street apologist". */
const spokenKind = (member: string) => member.replace(/\s*\([^)]*\)/g, "").trim();

/** What the website says after the coaching, or "" when the coaching named both the topic and the kind of member. */
export function nextPracticeToSay(group: GroupId, input: { next_topic?: unknown; next_member?: unknown }, said: string[]): string {
  const next = nextPractice(group, String(input.next_topic ?? ""), String(input.next_member ?? ""));
  if (!next) return "";
  const kind = spokenKind(next.member);
  if (names(said, next.topic_name) && names(said, kind)) return "";
  const a = /^[aeiou]/i.test(kind) ? "an" : "a";
  return `For your next practice, try "${next.topic_name}" with ${a} ${kind}.`;
}
