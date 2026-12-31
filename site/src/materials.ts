import skill from "../../skills/apologetics-boot-camp/SKILL.md";
import rules from "../fetched/thought-and-word-rules.md";
import methodology from "../../skills/apologetics-boot-camp/sops/01-methodology-questioning-them-to-death.md";
import bank from "../../skills/apologetics-boot-camp/sops/20-response-bank.md";
import plans from "../../skills/apologetics-boot-camp/sops/21-training-plans.md";

import islamSop from "../../skills/apologetics-boot-camp/sops/islam/10-islam.md";
import islamBank from "../../skills/apologetics-boot-camp/sops/islam/20-response-bank-islam.md";
import islamPlan from "../../skills/apologetics-boot-camp/sops/islam/21-training-plans-islam.md";
import islamMore from "../../skills/apologetics-boot-camp/sops/islam/22-more-responses-islam.md";
import islamFixed from "../../skills/apologetics-boot-camp/sops/islam/fixed-pieces.md";
import ibnMasudPage from "../../skills/apologetics-boot-camp/sops/islam/30-islam-ibn-masud.md";

import jwSop from "../../skills/apologetics-boot-camp/sops/jehovahs-witnesses/11-jehovahs-witnesses.md";
import jwBank from "../../skills/apologetics-boot-camp/sops/jehovahs-witnesses/20-response-bank-jehovahs-witnesses.md";
import jwPlan from "../../skills/apologetics-boot-camp/sops/jehovahs-witnesses/21-training-plans-jehovahs-witnesses.md";
import jwMore from "../../skills/apologetics-boot-camp/sops/jehovahs-witnesses/22-more-responses-jehovahs-witnesses.md";
import jwFixed from "../../skills/apologetics-boot-camp/sops/jehovahs-witnesses/fixed-pieces.md";

import jewishSop from "../../skills/apologetics-boot-camp/sops/jewish-people/12-jewish-people.md";
import jewishBank from "../../skills/apologetics-boot-camp/sops/jewish-people/20-response-bank-jewish-people.md";
import jewishPlan from "../../skills/apologetics-boot-camp/sops/jewish-people/21-training-plans-jewish-people.md";
import jewishMore from "../../skills/apologetics-boot-camp/sops/jewish-people/22-more-responses-jewish-people.md";
import jewishFixed from "../../skills/apologetics-boot-camp/sops/jewish-people/fixed-pieces.md";

import atheismSop from "../../skills/apologetics-boot-camp/sops/atheism/13-atheism.md";
import atheismBank from "../../skills/apologetics-boot-camp/sops/atheism/20-response-bank-atheism.md";
import atheismPlan from "../../skills/apologetics-boot-camp/sops/atheism/21-training-plans-atheism.md";
import atheismMore from "../../skills/apologetics-boot-camp/sops/atheism/22-more-responses-atheism.md";
import atheismFixed from "../../skills/apologetics-boot-camp/sops/atheism/fixed-pieces.md";

import iconSop from "../../skills/apologetics-boot-camp/sops/icon-veneration/14-icon-veneration.md";
import iconBank from "../../skills/apologetics-boot-camp/sops/icon-veneration/20-response-bank-icon-veneration.md";
import iconPlan from "../../skills/apologetics-boot-camp/sops/icon-veneration/21-training-plans-icon-veneration.md";
import iconMore from "../../skills/apologetics-boot-camp/sops/icon-veneration/22-more-responses-icon-veneration.md";
import iconFixed from "../../skills/apologetics-boot-camp/sops/icon-veneration/fixed-pieces.md";

import ldsSop from "../../skills/apologetics-boot-camp/sops/latter-day-saints/15-latter-day-saints.md";
import ldsBank from "../../skills/apologetics-boot-camp/sops/latter-day-saints/20-response-bank-latter-day-saints.md";
import ldsPlan from "../../skills/apologetics-boot-camp/sops/latter-day-saints/21-training-plans-latter-day-saints.md";
import ldsMore from "../../skills/apologetics-boot-camp/sops/latter-day-saints/22-more-responses-latter-day-saints.md";
import ldsFixed from "../../skills/apologetics-boot-camp/sops/latter-day-saints/fixed-pieces.md";

import coachPreamble from "../prompts/coach-on-the-site.md";
import practicePreamble from "../prompts/practice-on-the-site.md";

interface Group {
  name: string;
  sop: string;
  bank: string;
  /** More of what its members say, numbered on from the bank, for practice alone. Training reads all it is given at each of
   *  his turns, and with these rows a sitting begun with nothing in the cache would come to its limit of cost after about half as many. */
  more?: string;
  plan: string;
  fixed: string;
}

export const GROUPS: Record<string, Group> = {
  islam: { name: "Muslims", sop: islamSop, bank: islamBank, more: islamMore, plan: islamPlan, fixed: islamFixed },
  "jehovahs-witnesses": { name: "Jehovah's Witnesses", sop: jwSop, bank: jwBank, more: jwMore, plan: jwPlan, fixed: jwFixed },
  "jewish-people": { name: "Jewish people", sop: jewishSop, bank: jewishBank, more: jewishMore, plan: jewishPlan, fixed: jewishFixed },
  atheism: { name: "Atheists", sop: atheismSop, bank: atheismBank, more: atheismMore, plan: atheismPlan, fixed: atheismFixed },
  "icon-veneration": { name: "Icon veneration", sop: iconSop, bank: iconBank, more: iconMore, plan: iconPlan, fixed: iconFixed },
  "latter-day-saints": { name: "Latter-day Saints", sop: ldsSop, bank: ldsBank, more: ldsMore, plan: ldsPlan, fixed: ldsFixed },
};

const file = (name: string, text: string) => `\n\n<file name="${name}">\n${text.trim()}\n</file>`;

function withoutRows(bank: string, [first, last]: [number, number]): string {
  const [table, ...rest] = bank.split(/\n(?=## )/);
  const kept = table!.split("\n").filter((line) => {
    const n = Number(cells(line)[0]);
    return !(n >= first && n <= last);
  });
  return [kept.join("\n"), ...rest].join("\n");
}

/** leftOut: the first and last numbers of the rows of the group's bank that the coach is not given. */
export function coachSystem(groupId: string, leftOut?: [number, number]): [string, string] {
  const g = GROUPS[groupId];
  const shared =
    coachPreamble.trim() +
    file("SKILL.md", skill) +
    file("thought-and-word-rules/SKILL.md", rules) +
    file("sops/01-methodology-questioning-them-to-death.md", methodology) +
    file("sops/20-response-bank.md", bank) +
    file("sops/21-training-plans.md", plans);
  const approved = /^Status: approved\s*$/m.test(g.fixed);
  const own =
    `The trainee has chosen this group: ${g.name}. Its materials follow.` +
    file("sops/group-sop.md", g.sop) +
    file("sops/group-response-bank.md", leftOut ? withoutRows(g.bank, leftOut) : g.bank) +
    file("sops/group-training-plan.md", g.plan) +
    (approved ? file("fixed/group.md", g.fixed) : "\n\nThis group has no approved fixed pieces, so compose those parts yourself.");
  return [shared, own];
}


const THEIR_ANSWERS = "### B′. Their answers";

export function theirAnswers(sop: string): string {
  const body = sop.slice(sop.indexOf(THEIR_ANSWERS) + THEIR_ANSWERS.length);
  const end = body.search(/^#{1,3} /m);
  return THEIR_ANSWERS + (end < 0 ? body : body.slice(0, end));
}

/** The skill's own rule for the member (his arguments, no fitting row, restating), so practice and training share one. */
const MEMBER_RULES_START = "    - only the arguments recorded in the group's material";
export const memberRules = (): string => (skill.split("\n").find((l) => l.startsWith(MEMBER_RULES_START)) ?? "").replace(/^\s*- /, "");

/** The cells of a table row, less the space round them (a cell may hold an escaped bar); none for a line that is no row. */
const cells = (line: string): string[] => (line.startsWith("|") ? line.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim()) : []);
const row = (...c: string[]) => `| ${c.join(" | ")} |`;

/** Whom a practice's call to the model is for: the member's next line, or the coach's hint or coaching. */
export type Part = "member" | "coach";

/** A source without its web address. The member names a book or a site when he is asked how he knows, never an address,
 *  and the addresses were more than a tenth of what each of his lines read and paid for. A bracket that holds only a site's
 *  address, such as "([jw.org](https://...))", goes whole; any other link leaves its words. */
const ADDRESS_ALONE = /\s*\(\[[\w-]+(?:\.[\w-]+)+\]\([^)]*\)\)/g;
const named = (source: string): string => source.replace(ADDRESS_ALONE, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");

/** A table with each source by its name alone. The member's is without the trainee's replies, and only the coach's has them. */
const given = (text: string, part: Part): string =>
  text.split("\n").map((l) => { const c = cells(l); return c.length === 4 ? row(c[0], c[1], named(c[2]), ...(part === "coach" ? [c[3]] : [])) : l; }).join("\n").trim();
/** The trainee's reply to each row of a table, by the row's number. */
const replyRows = (text: string): string => text.split("\n").map(cells).filter((c) => c.length === 4).map((c) => row(c[0], c[3])).join("\n");

/** A group's bank and its "Their answers" for a practice, in two parts: what the member says, and what the trainee
 *  answers, for the coach alone. The debate lines and what moved those who turned, under the bank's later headings, are
 *  the trainee's too. */
export function practiceMaterials(bank: string, theirs: string): { his: string; replies: string } {
  const [first, ...rest] = bank.trim().split(/\n(?=## )/);
  const claims = theirs.split("\n").map(cells).filter((c) => c.length === 3 && c[0] !== "They say" && !/^-+$/.test(c[0])).map((c) => `- ${c[0]}`);
  return {
    his: given(first, "member") + `\n\n### What else his people say (the SOP's Section B′)\n\n${claims.join("\n")}`,
    replies: "For you as the coach, at a time-out and at the end. The member has heard none of this: he answers only what the trainee has said aloud.\n\n" +
      `## The trainee's reply to each row of the response bank\n\n${[replyRows(first), ...rest, theirs].map((part) => part.trim()).join("\n\n")}`,
  };
}

/** The pages of the practice topics that have one, a short tree of questions and replies. Each is given with the row of the
 *  group's second file that opens its topic, a row that only that topic's practice holds. */
const TOPIC_PAGES: { group: string; row: number; page: string }[] = [{ group: "islam", row: 260, page: ibnMasudPage }];

/** The rows of a group's second file that a practice is given (moreFor in src/practice.ts chooses them): those that every
 *  practice on the group is (for one who has left his people, every practice with him), and those for this one alone. */
export interface More {
  every: number[];
  here: number[];
}

/** A group's second file, or its table alone, with these rows and no others. */
const only = (more: string, numbers: number[]): string => {
  const kept = new Set(numbers);
  return more.trim().split("\n").filter((l) => !/^\| *\d+ *\|/.test(l) || kept.has(Number(cells(l)[0]))).join("\n");
};
const table = (text: string): string => text.split("\n").filter((l) => l.startsWith("|")).join("\n");

/** What a practice's call is given, in blocks that are cached apart. The coach's begins with the member's, so that both
 *  read the one cache, and adds the trainee's replies. A member's call never holds them: with them in his sight and a
 *  rule against using them, he said two of the bank's replies before the trainee had, in two tries of two (release run
 *  51723506915, atheists, rows 98 and 99). The last block holds the rows for this practice alone, so that the next one on
 *  the group finds all the rest in the cache. A practice begun before the second files came has no more. */
export function practiceSystem(groupId: string, part: Part, more?: More): string[] {
  const g = GROUPS[groupId], coach = part === "coach";
  const every = g.more && more?.every.length ? only(g.more, more.every) : "";
  const here = g.more && more?.here.length ? table(only(g.more, more.here)) : "";
  const shared = practicePreamble.trim() + "\n\n## The member's rules\n\n" + memberRules() + file("thought-and-word-rules/SKILL.md", rules) + file("sops/20-response-bank.md", bank);
  const { his, replies } = practiceMaterials(g.bank, theirAnswers(g.sop));
  const own =
    `The person has chosen this group: ${g.name}. Its materials follow.` +
    file("sops/group-response-bank.md", his) + (every && file("sops/group-more-responses.md", given(every, "member")));
  const forTheCoach = file("sops/group-replies-for-the-coach.md", replies) + (every && file("sops/group-more-replies-for-the-coach.md", replyRows(every)));
  const forThisOne = here && file("sops/group-responses-for-this-conversation.md",
    "More rows of the response bank, for this conversation: those on its topic, and others that not every kind of member would say. " +
    "Where the rows tell of more than one life, he has lived one of them, and tells no other in the same talk. " +
    "Where two rows of the bank, here or above, can't both be true, he holds to the one that he has said." +
    (coach ? " The last column is the trainee's reply, for you as the coach. The member has heard none of it." : "") + "\n\n" + given(here, part));
  const page = coach ? TOPIC_PAGES.find((p) => p.group === groupId && more?.here.includes(p.row))?.page : undefined;
  const thePage = page ? file("sops/group-topic-page.md",
    "The page for this topic, for you as the coach. The member has heard none of it. For a time-out's hint, take the question of the step " +
    "that the talk has reached (its Ask line), said as one short question. At the end, take the answer and the better words from the " +
    "page's reply to what he said.\n\n" + page) : "";
  const last = (forThisOne + thePage).trim();
  return [shared, own, ...(coach ? [forTheCoach.trim()] : []), ...(last ? [last] : [])];
}

const RESTATING = "Once the trainee has answered his point directly";
const IN_PASSING = "He may mention a true verse", BRINGING = "Any other verse, source";

const NO_READING = "When they press him on a verse or a question that no row";

/** The sentences of his rules that he breaks when pressed, for the note at his next line (engine.ts, memberNote): the
 *  skill's on restating a point and on what he may bring, and practice's on a verse no row speaks to, less its example,
 *  which is one group's. Taken from the rules themselves, so that a change to them reaches the note. On a topic,
 *  the two places that send him to the rows send him to the topic's: pressed there, he had taken rows of other topics. */
export const pressedRules = (onTopic = false): string => {
  const pressed = [memberRules(), practicePreamble].flatMap((rules) => rules.split(/(?<=\.) (?=[A-Z])/))
    .filter((s) => [RESTATING, IN_PASSING, BRINGING, NO_READING].some((start) => s.startsWith(start)))
    .map((s) => s.replace(/ \([^)]*\)/, "")).join(" ");
  return onTopic
    ? pressed.replace("argument from the bank", "argument from the topic's rows").replace("a point the rows do give him", "a point the topic's rows do give him")
    : pressed;
};

const HIS_NAME = "He speaks of himself as", NO_NAME = "If they have not told him their name", NO_TITLE = "He gives them no title";

/** Practice's own rules on how he speaks of himself and calls them (step 3), for the same note: over a long talk he went
 *  back to his own name and to the title they gave him. */
export const callingRules = (): string =>
  practicePreamble.split(/(?<=\.) (?=[A-Z])/).filter((s) => [HIS_NAME, NO_NAME, NO_TITLE].some((start) => s.startsWith(start)))
    .map((s) => s.replace(/ \([^)]*\)/, "")).join(" ");

const ONE_SUBJECT = "He brings up no other subject";

/** Practice's own rule that keeps the member on the topic, for the same note: the skill's rule lets a cornered member
 *  change the subject and draw on the whole bank, and in practice step 1's rule wins. */
export const topicRule = (): string =>
  practicePreamble.split(/(?<=\.) (?=[A-Z])/).find((s) => s.startsWith(ONE_SUBJECT)) ?? "";
