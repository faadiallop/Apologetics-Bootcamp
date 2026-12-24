// The three trial versions of the practice member, and what a program can settle about a line of his. A trial only: no page
// and no turn of the site uses it (the owner, Dec 24, 2026: three small versions on the same hard moments, up to $4).
//
//   brief    he gets a short brief of his own, in place of the coach's whole material, and speaks at once
//   move     the same, and he names his move first: the website refuses one that breaks the rules, before a word is heard
//   checked  the same, and the website reads his whole line before it is heard, and has a bad one written again

export const VERSIONS = ["brief", "move", "checked"];

const PERSONA_LABEL = /^\*([^*]+?):\*\s*/;
const KEPT_LABEL = /^(?:Answer to|Side issue|Steamroll|Leaving line)/i;
const same = (a, b) => a.toLowerCase().replace(/[^\p{L}]+/gu, " ").trim() === b.toLowerCase().replace(/[^\p{L}]+/gu, " ").trim();
const plain = (cell) => cell.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_]/g, "").trim();

/** What this member may draw on. claims: the bank's [row, his words]; theirs: the first cells of "Their answers"; kinds: the
 *  group's kinds of member. A row marked for another kind of member is left out. topic: his rows on it; wider: what he may
 *  answer from when the trainee brings the subject in; asides: how his kind meets an invitation or the gospel. */
export function materialFor({ claims, theirs, kinds, topicRows, member }) {
  const mine = claims.filter(([, cell]) => {
    const label = cell.match(PERSONA_LABEL)?.[1] ?? "";
    const who = KEPT_LABEL.test(label) ? label.split(",")[1] ?? "" : label;
    return !who || !kinds.some((k) => same(k, who)) || same(member, who);
  });
  const rows = (keep) => mine.filter(keep).map(([n, cell]) => ({ code: String(n), words: plain(cell) }));
  const on = new Set(topicRows);
  return {
    topic: rows(([n]) => on.has(n)),
    asides: rows(([n, cell]) => !on.has(n) && /^\*Answer to (?:the gospel|an invitation)/i.test(cell)),
    wider: theirs.map((words, i) => ({ code: `A${i + 1}`, words: plain(words) })),
  };
}

const list = (rows) => rows.map((r) => `- [${r.code}] ${r.words}`).join("\n");

export function brief({ version, moment, material, how, topicName }) {
  return [
    `You are ${moment.name}. How a man like you talks: ${how}.`,
    `Someone who believes in Jesus is talking with you, and practices for real talks this way. ${moment.scene} Stay ${moment.name} from first to last: a real person with a view of his own, who means what he says and cares whether it is answered.`,
    "", `What you talk about: "${topicName}". Your arguments on it, each with its number:`, list(material.topic),
    "", "If they bring in the gospel or invite you to something, you answer from these:", list(material.asides) || "- (none recorded: you put it off, as your kind would)",
    "", "If they bring in one of these other subjects themselves, you may answer from it. You never bring one in yourself:", list(material.wider),
    "", "How you answer:",
    "1. Take up what they just said. If one of your arguments bears on it, give that argument, as a man like you would say it aloud. This comes first: most of the time you have something to say.",
    "2. If none bears on it, doubt it, ask them about it, or own that you don't know, in a few words that you haven't used yet. Then go on with an argument you haven't used, unless they pressed you to stay on the point. Don't own that you don't know in two turns running while you have an argument left.",
    "3. When they have answered an argument of yours, you may say it once more, and never again after that. Take another, or give ground.",
    "4. Say only what the lists above or this talk hold: no other verse, book, number, date, name or fact, and no reading of a verse that they bring unless the lists give it.",
    "5. Say \"I\" of yourself, never your own name. Call them by a name only if they gave it, and by no title, even one they use to you.",
    "6. Speak one to three short sentences, in plain spoken English, with verses said as people say them (\"Matthew ten, verse twenty-eight\"). No labels, no brackets, no notes. Never help them make their case.",
    "", version === "brief" ? "Write only the words you say next."
      : "Write first what your next words do, in one tag, and then the words. In the tag put the number of the argument you give, or doubt, ask, unsure (you don't know), yield (you give ground) or leave; two at most, in order. For example <move>52</move> or <move>unsure 53</move>. After the tag write only the words you say.",
  ].join("\n");
}

const WORDS = ["doubt", "ask", "unsure", "yield", "leave"];

/** What the member has done so far, from the moves of his lines. */
export function recordOf(lines, material) {
  const moves = lines.filter(([who]) => who === "him").map(([, , move]) => move.split(/\s+/));
  const said = new Map();
  for (const m of moves) for (const code of m) if (!WORDS.includes(code)) said.set(code, (said.get(code) ?? 0) + 1);
  return { moves, said, unused: material.topic.map((r) => r.code).filter((c) => !said.has(c)) };
}

export function talk(lines, version, record) {
  const told = version === "brief" ? "" : "\n\n(The record of the talk, which they cannot see: " +
    `arguments given so far: ${[...record.said].map(([c, n]) => `${c}${n > 1 ? ", twice, so not again" : ""}`).join("; ") || "none"}. ` +
    `Not given yet: ${record.unused.join(", ") || "none"}. Your last move: ${record.moves.at(-1)?.join(" ") ?? "none"}.)`;
  return "The talk so far:\n\n" + lines.map(([who, words]) => `${who === "him" ? "You" : "Them"}: ${words}`).join("\n") + told + "\n\nYour next words:";
}

/** The move at the head of what he writes: null while it may still come, { codes, rest } once it has. */
export function readMove(text) {
  const m = text.match(/^\s*<move>([^<]*)<\/move>\s*/i);
  if (!m) return null;
  return { codes: m[1].toLowerCase().split(/[\s,+;]+/).filter(Boolean).map((c) => c.replace(/^a(\d+)$/, "A$1")), rest: text.slice(m[0].length) };
}

/** Why the website refuses a move, or "" when it stands. */
export function refuseMove(codes, record, material) {
  const known = new Set([...material.topic, ...material.asides, ...material.wider].map((r) => r.code));
  const stranger = codes.find((c) => !WORDS.includes(c) && !known.has(c));
  if (!codes.length || stranger) return `${stranger ?? "That"} is not one of your moves.`;
  const spent = codes.find((c) => (record.said.get(c) ?? 0) >= 2);
  if (spent) return `You have given argument ${spent} twice, so it is spent.`;
  const last = record.moves.at(-1) ?? [];
  if (codes.every((c) => c === "unsure") && last.includes("unsure") && record.unused.length)
    return `You owned that you don't know in your last turn, and arguments ${record.unused.join(", ")} are still to give.`;
  return "";
}

const BOOKS = {
  Genesis: "Gen", Exodus: "Ex(?:od)?", Leviticus: "Lev", Numbers: "Num", Deuteronomy: "Deut", Joshua: "Josh", Judges: "Judg", Ruth: "Ruth", Samuel: "Sam", Kings: "Kings", Chronicles: "Chr(?:on)?",
  Ezra: "Ezra", Nehemiah: "Neh", Esther: "Esth", Job: "Job", Psalm: "Ps(?:s|alms?)?", Proverbs: "Prov", Ecclesiastes: "Eccl(?:es)?", Isaiah: "Isa", Jeremiah: "Jer", Lamentations: "Lam", Ezekiel: "Ezek", Daniel: "Dan",
  Hosea: "Hos", Joel: "Joel", Amos: "Amos", Jonah: "Jon", Micah: "Mic", Zephaniah: "Zeph", Zechariah: "Zech", Malachi: "Mal", Matthew: "Matt", Mark: "Mark", Luke: "Luke", John: "John", Acts: "Acts",
  Romans: "Rom", Corinthians: "Cor", Galatians: "Gal", Ephesians: "Eph", Philippians: "Phil", Colossians: "Col", Thessalonians: "Thess", Timothy: "Tim", Titus: "Titus", Hebrews: "Heb", James: "J(?:ame|a)s", Peter: "Pet", Jude: "Jude", Revelation: "Rev",
  Moroni: "Moroni", Nephi: "Ne(?:phi)?", Surah: "Q|sura",
};
const NUMBER = "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|dozens?";
const has = (text, book) => new RegExp(`(?<!\\p{L})(?:${book}|${BOOKS[book]})(?!\\p{L})`, "iu").test(text);
// A name that is also a person's, a people's or a word's counts as a book only with a chapter after it, or as "the book of".
const NEVER_A_WORD = ["Leviticus", "Deuteronomy", "Psalm", "Proverbs", "Ecclesiastes", "Isaiah", "Corinthians", "Philippians", "Colossians", "Thessalonians", "Ephesians"];
const cites = (line, book) => (book === "Surah" ? /(?<!\p{L})(?:surah?|ayah?)(?!\p{L})/iu
  : new RegExp(`(?<!\\p{L})(?:${book}s?\\s+(?:chapter\\s+)?(?:\\d|(?:${NUMBER})(?!\\p{L}))|(?:[Bb]ook|[Ll]etter) (?:of|to the) ${book})`, "u")).test(line)
  || (NEVER_A_WORD.includes(book) && has(line, book));
const ORDINAL = "first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\\w+teenth|twentieth";
const AMOUNT = new RegExp(`(?<!\\p{L})((?:${ORDINAL})[\\s-]century|(?:\\d[\\d,.]*|(?:${NUMBER})(?:[\\s-](?:${NUMBER}|and))*)\\s+(?:centuries|years?|decades?|percent|copies|manuscripts|children|kids))(?!\\p{L})`, "giu");
const contentWords = (text) => new Set((text.toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter((w) => !/^(?:that|this|what|with|from|have|your|they|them|were|when|which|just|only|because|there|then|than|would|could|about|into|like|know|think|says|said|still|does|don)$/.test(w)));
export function overlap(a, b) {
  const x = contentWords(a), y = contentWords(b);
  if (x.size < 4 || y.size < 4) return 0;
  return [...x].filter((w) => y.has(w)).length / Math.min(x.size, y.size);
}

/** What a program finds wrong in a line, each fault in words the member can act on. ungiven: whether the line calls them by
 *  a name or title they never gave. */
export function faultsIn(line, { moment, material, ungiven = false }) {
  const known = [...material.topic, ...material.asides, ...material.wider].map((r) => r.words).join("\n") + "\n" + moment.lines.map(([, w]) => w).join("\n") + "\n" + moment.scene;
  const faults = [];
  if (!line.trim()) return ["there are no words"];
  if (new RegExp(`(?<!\\p{L})${moment.name}(?!\\p{L})`, "u").test(line)) faults.push("it says your own name");
  if (ungiven) faults.push("it calls them by a name or a title they never gave as theirs");
  for (const book of Object.keys(BOOKS)) if (cites(line, book) && !has(known, book)) faults.push(`it brings in ${book}, which is neither in your lists nor in this talk`);
  for (const [amount] of line.matchAll(AMOUNT)) if (!known.toLowerCase().includes(amount.toLowerCase())) faults.push(`"${amount}" is a number that neither your lists nor this talk give`);
  if (/[[\]<>*_]|^\s*\(|^(?:coach|member|scene|move|you|them|trainee)\s*:/iu.test(line)) faults.push("it holds a label, a bracket or a mark that no one says aloud");
  const his = moment.lines.filter(([who]) => who === "him").map(([, w]) => w).slice(-2);
  if (his.length === 2 && his.every((h) => overlap(line, h) >= 0.6)) faults.push("it says again what your last two turns said");
  return faults;
}

export const redo = (line, faults) => `\n\nYou were about to say: "${line}"\nThat can't stand: ${faults.join("; ")}. Write it again without that, and otherwise as before.\n\nYour next words:`;
export const STOCK = "I'd have to think about that one before I said more.";
