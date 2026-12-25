// The member never says his own name (prompts/practice-on-the-site.md, step 3). Told so, the member of the icon
// veneration practice still called the trainee by it in every reply of two tries ("I'd look to the Church for that,
// Tom", run 50942009594), and spoke of himself by it ("Andriy's wife is waiting with the car", run 50939845821). So
// the website takes his own name out of his lines: as a word of address it goes, and as "Tom's" it becomes "my".
// The reply is passed on as it streams, holding back only a tail that could still become his name.

// Release run 51044175882 let two more through ("Well, Daniel here would say ...", "Thanks, Tom to you too"). No rule
// can take every use of a name out while the name may be a real reference (Witnesses quote the book of Daniel). So the
// website chooses his name, from these, which are in none of the group's material (test/member-chosen-name.test.ts)
// and nowhere in Scripture (measure/checks.py, member-names), and takes every use of a chosen name out of his lines.
export const MEMBER_NAMES = {
  islam: ["Tariq", "Bilal", "Faisal", "Karim"],
  "jehovahs-witnesses": ["Gary", "Craig", "Dale", "Barry"],
  "jewish-people": ["Doron", "Eyal", "Ilan", "Ronen"],
  atheism: ["Trevor", "Colin", "Derek", "Shane"],
  "icon-veneration": ["Kostas", "Bogdan", "Vasily", "Milan"],
  "latter-day-saints": ["Tyler", "Brandon", "Kyle", "Garrett"],
  "hebrew-israelites": ["Curtis", "Terrence", "Andre", "Maurice"],
} as const;
const CHOSEN = new Set<string>(Object.values(MEMBER_NAMES).flat());

/** One of the group's names, never the trainee's own first name. */
export function chooseMemberName(group: keyof typeof MEMBER_NAMES, traineeName = "", pick = (n: number) => Math.floor(Math.random() * n)): string {
  const theirs = traineeName.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  const names = MEMBER_NAMES[group].filter((n) => n.toLowerCase() !== theirs);
  return names[pick(names.length)];
}

const MODAL = "(?:(?:would|could|should|might|must|had)n['\u2019]t|won['\u2019]t|would|will|can|could|should|might|must|'d|\u2019d|'ll|\u2019ll)";

// Site rounds 51592197311 and 51596302001: he spoke of himself by name before other verbs too, and with the name only
// taken out his lines were broken: "covered enough for today has to go", "Well here is no theologian", "the page doesn't
// carry that in his head". So his name as the subject of one of these verbs becomes "I", with the verb that goes with it.
const WITH_I: Record<string, string> = { is: "am", isn: "am not", was: "was", wasn: "wasn't", has: "have", hasn: "haven't", does: "do", doesn: "don't", goes: "go" };
const PLAIN_S = "says|knows|thinks|believes|wants|needs|means|feels|holds|trusts|keeps|prays|stands|hears|sees|reads|takes|gives|tells|likes|loves|finds|hopes|comes|lives|works|agrees|remembers|understands|venerates";
const SAME_WITH_I = "said|told|went|came|heard|read|grew|had|did|didn['\u2019]t|never";
const SUBJECT_VERB = `(\\s+(?:just|only|still|also|really|always))?\\s+(?:(is|was|has|does)n['\u2019]t|(is|was|has|does|goes|${PLAIN_S})|(${SAME_WITH_I}))(?![\\p{L}\\p{N}'\u2019])`;
// A question put to them after his name, with its comma dropped ("Tell me, Kostas did you ever read it?"), is no claim of his.
const ASKS_THEM = "(?!\\s+(?:is|was|has|does|did)(?:n['\u2019]t)?\\s+(?:you|he|she|it|we|they|this|that|there|your|anyone|anybody)(?![\\p{L}\\p{N}]))";
// A priest may call himself by his title too ("Father Kostas has to go"), but God is not his title ("the Father Kostas prays to").
const HIS_TITLE = "(?:(?<!(?<!\\p{L})(?:[Tt]he|[Oo]ur|[Mm]y|God|Heavenly)\\s+)Father\\s+)?";
const MADE_I = "\u0001";

/** "Gary here doesn't carry that in his head" as he would say it: "I don't carry that in my head". */
function subjectToI(line: string, n: string): string {
  return line
    .replace(new RegExp(`(?<![\\p{L}\\p{N}])${HIS_TITLE}${n}(?:\\s+here)?${ASKS_THEM}${SUBJECT_VERB}`, "gu"), (_, adverb: string | undefined, not?: string, verb?: string, same?: string) =>
      `${MADE_I}I${adverb ?? ""} ${not ? WITH_I[`${not}n`] : verb ? (WITH_I[verb] ?? verb.slice(0, -1)) : same}`)
    .replace(new RegExp(`${MADE_I}([^.!?\u2026${MADE_I}]*)`, "g"), (_, clause: string) => clause.replace(/\bin his (own )?head\b/g, "in my $1head"));
}

const MARK_OPEN = "<member>";
const MARK_CLOSE = "</member>";
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The member's name, from the first reply's "Here's Tom". */
export function memberName(firstReply: string): string | null {
  return firstReply.match(/\bHere's ([A-Z][a-z'\u2019-]{1,20})\b/)?.[1] ?? null;
}

/** A chosen name: every use of it goes. As the subject of a verb ("Gary here would say", "Gary has to go") it becomes "I"; anywhere
 *  else it goes with the comma that sets it off, and a sentence it began starts with a capital. */
function cleanChosen(line: string, name: string): string {
  const n = escape(name);
  return subjectToI(line, n)
    .replace(new RegExp(`\\b${n}['\u2019]s\\b`, "g"), "my")
    .replace(new RegExp(`\\b${HIS_TITLE}${n}(?:\\s+here)?(?=\\s+${MODAL}\\b|['\u2019](?:d|ll)\\b)`, "gu"), "I")
    .replace(new RegExp(`\\b${n}(?:\\s+here)?(?=['\u2019](?:d|ll)\\b)`, "g"), "I")
    .replace(new RegExp(`,\\s*${n}\\b(?=\\s*[.,!?…;:]|\\s|$)`, "g"), "")
    .replace(new RegExp(`(^|[.!?…]\\s+)${n}\\b,?\\s*(\\p{Ll})?`, "gu"), (_, before: string, c?: string) => before + (c ? c.toUpperCase() : ""))
    .replace(new RegExp(`\\s+${n}\\b`, "g"), "")
    .replace(new RegExp(`\\b${n}\\b\\s*`, "g"), "");
}

function cleanLine(line: string, name: string): string {
  if (CHOSEN.has(name)) return cleanChosen(line, name);
  const n = escape(name);
  let out = line
    .replace(new RegExp(`\\b${n}['\u2019]s\\b`, "g"), "my")
    .replace(new RegExp(`,\\s*${n}\\b(?=\\s*[.,!?…;:])`, "g"), "")
    .replace(new RegExp(`\\s+${n}(?=\\.\\.\\.|…)`, "g"), "")
    .replace(new RegExp(`(^|[.!?…]\\s+)${n},\\s*(\\p{Ll})?`, "gu"), (_, before: string, c?: string) => before + (c ? c.toUpperCase() : ""));
  return out;
}

/** The reply with the member's own name taken out of his lines. */
export function withoutOwnName(text: string, name: string | null): string {
  if (!name) return text;
  let out = "", at = 0;
  for (;;) {
    const open = text.indexOf(MARK_OPEN, at);
    if (open < 0) return out + text.slice(at);
    const start = open + MARK_OPEN.length;
    const close = text.indexOf(MARK_CLOSE, start);
    const end = close < 0 ? text.length : close;
    out += text.slice(at, start) + cleanLine(text.slice(start, end), name);
    if (close < 0) return out;
    at = close;
  }
}

/** Where the tail of the text might still become his name, or a mark: held back until it is known. */
function heldFrom(text: string, name: string): number {
  const narrow = heldNarrow(text, name);
  if (!CHOSEN.has(name)) return narrow;
  // A chosen name can go from anywhere in a sentence, and what is taken out can reach back over the comma or space
  // before it, so the sentence it is in, or may be starting in ("Da", "'Da"), is held until the sentence ends.
  let from = 0;
  for (const m of text.matchAll(/([.!?\u2026]['"\u2019\u201D)]*)\s+|<\/?member>/g)) from = m.index! + (m[1] ?? m[0]).length;
  const tail = text.slice(from);
  const n = escape(name);
  const inIt = new RegExp(`(?<![\\p{L}\\p{N}])${n}(?![\\p{L}\\p{N}])`, "u").test(tail);
  let starting = /(?<!\p{L})F(?:a(?:t(?:h(?:er?)?)?)?)?$|(?<!\p{L})Father\s+$/u.test(tail);
  for (let k = 1; k <= name.length && !starting; k++)
    starting = tail.endsWith(name.slice(0, k)) && !/[\p{L}\p{N}]/u.test(tail[tail.length - k - 1] ?? "");
  return inIt || starting ? Math.min(narrow, from) : narrow;
}

function heldNarrow(text: string, name: string): number {
  const window = name.length + 12;
  for (let p = Math.max(0, text.length - window); p < text.length; p++) {
    const tail = text.slice(p);
    const prefixOf = (whole: string) => whole.startsWith(tail);
    const words = tail.replace(/^,?\s*/, "");
    const couldBeName = (name + "'s ").startsWith(words) || (name + "\u2019s ").startsWith(words) || (name + "...").startsWith(words)
      || new RegExp(`^${escape(name)},\\s*$`).test(words) || (name + ",").startsWith(words);
    if ((/^[,\s<]/.test(tail) && (couldBeName || prefixOf(MARK_OPEN) || prefixOf(MARK_CLOSE))) || (p > 0 && /[\s>]/.test(text[p - 1]) && couldBeName))
      return backOverName(text, p, name);
  }
  return text.length;
}

/** A held tail that starts just after his name (", T…") holds the name too, since what follows decides it. */
function backOverName(text: string, p: number, name: string): number {
  const pattern = new RegExp(`(?:,?\\s*)${escape(name)}\\s*$`);
  for (let before = text.slice(0, p).match(pattern); before; before = text.slice(0, p).match(pattern)) p -= before[0].length;
  return p;
}

/** Passes the reply on as it comes, with the member's own name taken out of his lines. */
export function ownNameFilter(say: (text: string) => void, name: string | null) {
  let all = "", sent = 0;
  return {
    push(delta: string) {
      if (!name) return say(delta);
      all += delta;
      const safe = withoutOwnName(all.slice(0, heldFrom(all, name)), name);
      if (safe.length > sent) {
        say(safe.slice(sent));
        sent = safe.length;
      }
    },
    flush() {
      if (!name) return;
      const out = withoutOwnName(all, name);
      if (out.length > sent) say(out.slice(sent));
      sent = out.length;
    },
  };
}
