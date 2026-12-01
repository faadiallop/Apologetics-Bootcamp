// The skill's own files and the rules index, bundled into the Worker when it is
// built. Nothing is fetched at run time, and the text is the same for every trainee of a group,
// so the model's cache can be shared between them.

import skill from "../../skills/apologetics-boot-camp/SKILL.md";
// Fetched from faadiallop/foundations when the site is built (scripts/fetch-rules.mjs).
import rules from "../fetched/thought-and-word-rules.md";
import methodology from "../../skills/apologetics-boot-camp/sops/01-methodology-questioning-them-to-death.md";
import bank from "../../skills/apologetics-boot-camp/sops/20-response-bank.md";
import plans from "../../skills/apologetics-boot-camp/sops/21-training-plans.md";

import islamSop from "../../skills/apologetics-boot-camp/sops/10-islam.md";
import islamBank from "../../skills/apologetics-boot-camp/sops/20-response-bank-islam.md";
import islamPlan from "../../skills/apologetics-boot-camp/sops/21-training-plans-islam.md";
import islamFixed from "../../skills/apologetics-boot-camp/fixed/islam.md";

import jwSop from "../../skills/apologetics-boot-camp/sops/11-jehovahs-witnesses.md";
import jwBank from "../../skills/apologetics-boot-camp/sops/20-response-bank-jehovahs-witnesses.md";
import jwPlan from "../../skills/apologetics-boot-camp/sops/21-training-plans-jehovahs-witnesses.md";
import jwFixed from "../../skills/apologetics-boot-camp/fixed/jehovahs-witnesses.md";

import jewishSop from "../../skills/apologetics-boot-camp/sops/12-jewish-people.md";
import jewishBank from "../../skills/apologetics-boot-camp/sops/20-response-bank-jewish-people.md";
import jewishPlan from "../../skills/apologetics-boot-camp/sops/21-training-plans-jewish-people.md";
import jewishFixed from "../../skills/apologetics-boot-camp/fixed/jewish-people.md";

import atheismSop from "../../skills/apologetics-boot-camp/sops/13-atheism.md";
import atheismBank from "../../skills/apologetics-boot-camp/sops/20-response-bank-atheism.md";
import atheismPlan from "../../skills/apologetics-boot-camp/sops/21-training-plans-atheism.md";
import atheismFixed from "../../skills/apologetics-boot-camp/fixed/atheism.md";

import iconSop from "../../skills/apologetics-boot-camp/sops/14-icon-veneration.md";
import iconBank from "../../skills/apologetics-boot-camp/sops/20-response-bank-icon-veneration.md";
import iconPlan from "../../skills/apologetics-boot-camp/sops/21-training-plans-icon-veneration.md";
import iconFixed from "../../skills/apologetics-boot-camp/fixed/icon-veneration.md";

import coachPreamble from "../prompts/coach-on-the-site.md";

// The Reina-Valera 1909's text of the verses the materials cite, for training in Spanish.
// Written and checked by measure/spanish.py; the group's own file is named after its id.
import spanishShared from "../../skills/apologetics-boot-camp/scripture/es.md";
import spanishIslam from "../../skills/apologetics-boot-camp/scripture/es-islam.md";
import spanishJw from "../../skills/apologetics-boot-camp/scripture/es-jehovahs-witnesses.md";
import spanishJewish from "../../skills/apologetics-boot-camp/scripture/es-jewish-people.md";
import spanishAtheism from "../../skills/apologetics-boot-camp/scripture/es-atheism.md";
import spanishIcon from "../../skills/apologetics-boot-camp/scripture/es-icon-veneration.md";

interface Group {
  name: string;
  sop: string;
  bank: string;
  plan: string;
  fixed: string;
  /** Its verses in Spanish, from the Reina-Valera 1909. */
  spanish: string;
}

export const GROUPS: Record<string, Group> = {
  islam: { name: "Muslims", sop: islamSop, bank: islamBank, plan: islamPlan, fixed: islamFixed, spanish: spanishIslam },
  "jehovahs-witnesses": { name: "Jehovah's Witnesses", sop: jwSop, bank: jwBank, plan: jwPlan, fixed: jwFixed, spanish: spanishJw },
  "jewish-people": { name: "Jewish people", sop: jewishSop, bank: jewishBank, plan: jewishPlan, fixed: jewishFixed, spanish: spanishJewish },
  atheism: { name: "Atheists", sop: atheismSop, bank: atheismBank, plan: atheismPlan, fixed: atheismFixed, spanish: spanishAtheism },
  "icon-veneration": { name: "Icon veneration", sop: iconSop, bank: iconBank, plan: iconPlan, fixed: iconFixed, spanish: spanishIcon },
};

/** The languages a trainee may train in. A session keeps the one it began in. */
export const LANGUAGES = { en: "English", es: "Spanish" } as const;
export type Language = keyof typeof LANGUAGES;
/** Anything that is not a language the site knows is English, as every session was before there was a choice. */
export const languageOf = (given: unknown): Language => (given === "es" ? "es" : "en");

const file = (name: string, text: string) => `\n\n<file name="${name}">\n${text.trim()}\n</file>`;

/**
 * The coach's system prompt, in two parts: what every group shares, then this group's own.
 * In Spanish each part also carries its verses from the Reina-Valera 1909, under the names the
 * skill gives them, so that the coach quotes them word for word and fetches nothing.
 */
export function coachSystem(groupId: string, language: Language = "en"): [string, string] {
  const g = GROUPS[groupId];
  const shared =
    coachPreamble.trim() +
    file("SKILL.md", skill) +
    file("thought-and-word-rules/SKILL.md", rules) +
    file("sops/01-methodology-questioning-them-to-death.md", methodology) +
    file("sops/20-response-bank.md", bank) +
    file("sops/21-training-plans.md", plans) +
    (language === "es" ? file("scripture/es.md", spanishShared) : "");
  // A draft of the fixed pieces is left out: the skill uses only an approved file,
  // and a draft would be paid for on every turn for nothing.
  const approved = /^Status: approved\s*$/m.test(g.fixed);
  const own =
    `The trainee has chosen this group: ${g.name}. Its materials follow.` +
    file("sops/group-sop.md", g.sop) +
    file("sops/group-response-bank.md", g.bank) +
    file("sops/group-training-plan.md", g.plan) +
    (approved ? file("fixed/group.md", g.fixed) : "\n\nThis group has no approved fixed pieces, so compose those parts yourself.") +
    (language === "es" ? file(`scripture/es-${groupId}.md`, g.spanish) : "");
  return [shared, own];
}

