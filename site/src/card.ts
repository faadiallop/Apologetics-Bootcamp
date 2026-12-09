// The trainee's card as fields: what the progress screens show. The coach writes the card in words
// as the skill describes it (save_card), and beside it these fields (save_progress, save_round,
// save_milestones). Each save sends only the part that changed; the site merges them into the group's newest card, checks the whole against
// the schema below, and keeps it. The page reads the newest valid fields (GET /api/cards).

export const GROUP_IDS = ["islam", "jehovahs-witnesses", "jewish-people", "atheism", "icon-veneration"] as const;
export type GroupId = (typeof GROUP_IDS)[number];

/** The names shown for each group, everywhere a group is named on the page. */
export const GROUP_NAMES: Record<GroupId, string> = {
  islam: "Islam",
  "jehovahs-witnesses": "Jehovah's Witnesses",
  "jewish-people": "Judaism",
  atheism: "Atheism",
  "icon-veneration": "Icon veneration",
};

export const TACTIC_IDS = [
  "gather",
  "burden_of_proof",
  "rescues",
  "staying_on_topic",
  "steamroller",
  "questions_that_make_the_point",
  "turnabout",
  "finding_the_flaws",
  "experts_and_facts",
] as const;
export type TacticId = (typeof TACTIC_IDS)[number];

/**
 * The tactics each group's material uses, from its training plan. Jehovah's Witnesses' plan counts
 * facts under finding the flaws, so it has no experts and facts; the other groups use all nine.
 */
export const TACTICS_FOR: Record<GroupId, readonly TacticId[]> = {
  islam: TACTIC_IDS,
  "jehovahs-witnesses": TACTIC_IDS.filter((t) => t !== "experts_and_facts"),
  "jewish-people": TACTIC_IDS,
  atheism: TACTIC_IDS,
  "icon-veneration": TACTIC_IDS,
};

export const STAGES = ["foundation", "know_them", "method", "their_answers", "turn_to_christ"] as const;

/** Every lesson, stage by stage. The method's lessons are the argument, then one per tactic. */
export const LESSON_IDS = [
  "scripture_on_error",
  "carry_yourself",
  "background",
  "beliefs",
  "argument",
  ...TACTIC_IDS,
  "their_answers",
  "gospel",
  "bridge",
] as const;

export const DRILLS = [...TACTIC_IDS, "full_conversation", "bridge"] as const;

/** Passes in a row a tactic needs: two, and three for questions that make the point. */
const passesNeeded = (t: TacticId) => (t === "questions_that_make_the_point" ? 3 : 2);
/** These two are passed in sets of three rounds, three passing sets in a row. */
const BY_SETS: readonly TacticId[] = ["finding_the_flaws", "experts_and_facts"];

// ---------- the schema ----------
// One schema serves twice: the site checks a merged card against all of it, and the coach's tool is
// given it without what the API's strict mode can't take (numeric bounds, array lengths past 1),
// which only the site checks (forTheTool).

type Schema = { [key: string]: unknown };

const int = (minimum: number, maximum: number, description?: string): Schema => ({
  type: "integer",
  minimum,
  maximum,
  ...(description ? { description } : {}),
});
const intOrNull = (minimum: number, maximum: number, description: string): Schema => ({
  type: ["integer", "null"],
  minimum,
  maximum,
  description,
});
const str = (description: string): Schema => ({ type: "string", description });
const date = (description: string): Schema => ({ type: "string", format: "date", description });
const dateOrNull = (description: string): Schema => ({ type: ["string", "null"], format: "date", description });
const oneOf = (values: readonly unknown[], description?: string): Schema => ({
  enum: [...values],
  ...(description ? { description } : {}),
});
const object = (properties: Record<string, Schema>, description?: string): Schema => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
  ...(description ? { description } : {}),
});
const orNull = (schema: Schema, description: string): Schema => ({ anyOf: [schema, { type: "null" }], description });
const list = (items: Schema, description: string, extra: Schema = {}): Schema => ({ type: "array", items, description, ...extra });

const COUNT = (description: string) => int(0, 999, description);

const LESSON = object({
  id: oneOf(LESSON_IDS),
  passes_in_row: int(0, 9),
  passes_needed: int(1, 2, "2 for a stage's check (the foundation's, the premises'), else 1."),
});

const TACTIC = object({
  id: oneOf(TACTIC_IDS),
  status: oneOf(["not_taught", "drilling", "hard", "cleared"]),
  hits: int(0, 99, "Hits in his last three rounds."),
  chances: int(0, 99, "Chances in his last three rounds."),
  passes_in_row: int(0, 9, "Passing rounds in a row; for finding_the_flaws and experts_and_facts, 0 (they count sets)."),
  passes_needed: int(1, 3, "2; 3 for questions_that_make_the_point."),
  sets_in_row: intOrNull(0, 9, "finding_the_flaws and experts_and_facts only: passing sets of three rounds in a row, 3 needed. null for the others."),
});

const LAST_ROUND = object({
  date: date("The day of the round, YYYY-MM-DD."),
  drill: oneOf(DRILLS),
  round_in_drill: int(1, 99, "Which round of this drill it was today: 1 for the first."),
  counts: list(object({ id: oneOf(TACTIC_IDS), hits: int(0, 99), chances: int(0, 99) }), "Each tactic that came up in the round."),
  knowledge: int(0, 10),
  wisdom: int(0, 10),
  character: int(0, 10),
  overall: { type: "number", minimum: 0, maximum: 10, description: "The average of the three, to one decimal." },
  passed: { type: "boolean" },
  done_well: str("One sentence: what he did well, in plain words."),
  to_change: orNull(
    object({ said: str("His own words."), better: str("A better wording, in his plain words.") }),
    "The one thing to change, or null when there was nothing.",
  ),
});

// The coach saves the fields with three tools, each for a part of the card that changes together, so a
// save sends only the part that changed. Every field of a tool is required: a schema with many optional
// fields compiles to a grammar too large for the API's strict mode (tried Dec 9, 2026: one tool with
// seventeen optional fields was refused as "too large").

/** Where he stands: sent after a lesson's check or a round, and on any change of stage or plan. */
const PROGRESS: Record<string, Schema> = {
  stage: oneOf(STAGES, "The stage he is in."),
  beginner: { type: "boolean", description: "Whether he takes the beginner's lessons." },
  stopped_in: object(
    {
      kind: oneOf(["lesson", "drill", "none"]),
      id: oneOf([...LESSON_IDS, null], "The lesson or tactic, or null when kind is none."),
      progress: oneOf(["not_started", "part_way", "check_pending"]),
    },
    "Where he is now: the lesson or drill under way, so he picks up there.",
  ),
  next: str("One sentence: what he works on next. Never say how many passes remain."),
  hard_tactics: list(oneOf(TACTIC_IDS), "His hard tactics, in the skill's order; the first is the one he drills."),
  tactics: list(TACTIC, "Only the tactics whose entry changed; [] when none did. Each replaces the entry with the same id."),
  lessons: list(LESSON, "Only the lessons whose entry changed or began; [] when none did. Each replaces the entry with the same id."),
};

/** The round just coached: sent in the turn the round is coached. */
const ROUND: Record<string, Schema> = {
  last_round: LAST_ROUND,
  on_topic: orNull(
    object({ raised: int(0, 99), followed: int(0, 99), turns_to_return: int(0, 99) }),
    "His on-topic score, once the asking drills begin; else null.",
  ),
  passages: list(str("A reference, as 'Matthew 26:26–28'."), "Passages for him to review, the whole list as it now stands."),
  new_objections: list(
    object({ text: str("The objection or escape, in a sentence."), seen: str("Where it was seen.") }),
    "New objections or escapes met in this round only; [] when none. They are added to those already on his card.",
  ),
};

/** The milestones: sent when any of them changes. */
const MILESTONES: Record<string, Schema> = {
  personas: list(object({ level: oneOf([1, 2, 3]), passed: { type: "boolean" } }), "The first three members, always three, levels 1 to 3.", {
    minItems: 3,
    maxItems: 3,
  }),
  milestones: object(
    {
      street_ready: dateOrNull("The day he became street ready, or null."),
      capable: dateOrNull("The day he became capable, or null."),
      master: dateOrNull("The day he became a master, or null."),
    },
    "The days he reached each milestone.",
  ),
  rapid_fire: intOrNull(0, 10, "His best rapid-fire score out of 10 (capable needs 9), or null before any."),
  real_conversations: COUNT("Real conversations he has debriefed with you."),
  coaching: object({ passes_in_row: int(0, 9), trainees_debriefed: int(0, 99) }, "As the coach: passes in a row, and Christians he has trained and debriefed."),
  bridge: object(
    {
      gospel_in_row: int(0, 9, "Gospel tellings passed in a row; 2 needed."),
      crossing_hits_last5: int(0, 5, "Crossings made in his last five chances; 4 needed."),
      full_passes: int(0, 99, "Full conversations passed."),
    },
    "Turn to Christ.",
  ),
};

/** The whole stored card: every field required. `v`, `group` and `started_at` are kept by the site. */
export const CARD_SCHEMA: Schema = object({
  v: { const: 1 },
  group: oneOf(GROUP_IDS),
  started_at: date("The first day he trained with this group."),
  ...PROGRESS,
  tactics: list(TACTIC, "His group's tactics."),
  lessons: list(LESSON, "Each lesson he has begun."),
  last_round: orNull(LAST_ROUND, "The round just finished, or null before any round."),
  on_topic: ROUND.on_topic,
  passages: ROUND.passages,
  new_objections: list(ROUND.new_objections.items as Schema, "New objections he met."),
  ...MILESTONES,
});

/** The tools' inputs, by tool, before forTheTool takes out what strict mode can't hold. */
export const SAVE_SCHEMAS = {
  save_card: object({ card: str("The whole written card, as the skill describes it.") }),
  save_progress: object(PROGRESS),
  save_round: object(ROUND),
  save_milestones: object(MILESTONES),
};
export type SaveTool = keyof typeof SAVE_SCHEMAS;
export const SAVE_TOOLS = Object.keys(SAVE_SCHEMAS) as SaveTool[];

/** One save tool's call as a save: the written card, or the fields it carries. */
export function saveFrom(tool: SaveTool, input: Record<string, unknown>): CardSave | null {
  if (tool === "save_card") return typeof input.card === "string" && input.card.trim() ? { card: input.card, fields: {} } : null;
  if (tool === "save_round") {
    const { new_objections, ...fields } = input;
    return { fields, objections: Array.isArray(new_objections) ? (new_objections as Objection[]) : [] };
  }
  return { fields: { ...input } };
}

/** The schema as the API's strict mode takes it: without the bounds it can't enforce, which the site checks. */
export function forTheTool(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(forTheTool);
  if (!schema || typeof schema !== "object") return schema;
  const out: Schema = {};
  for (const [k, v] of Object.entries(schema as Schema)) {
    if (k === "minimum" || k === "maximum" || k === "maxItems" || k === "minLength" || k === "maxLength") continue;
    if (k === "minItems" && typeof v === "number" && v > 1) continue;
    // `properties` is a map of names, not a schema, so its names are kept as they are.
    out[k] = k === "properties" ? Object.fromEntries(Object.entries(v as Schema).map(([n, s]) => [n, forTheTool(s)])) : forTheTool(v);
  }
  return out;
}

// ---------- checking ----------

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (v: string) => DATE.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z"));
const typeOf = (v: unknown) => (v === null ? "null" : Array.isArray(v) ? "array" : Number.isInteger(v) ? "integer" : typeof v);

/** Every way a value breaks a schema, as short readable lines. Only the keywords this file uses are known. */
export function problems(value: unknown, schema: Schema, path = "card"): string[] {
  if (schema.anyOf) {
    const each = (schema.anyOf as Schema[]).map((s) => problems(value, s, path));
    return each.some((p) => p.length === 0) ? [] : each.reduce((a, b) => (a.length <= b.length ? a : b));
  }
  const out: string[] = [];
  if ("const" in schema && value !== schema.const) return [`${path} must be ${JSON.stringify(schema.const)}`];
  if (schema.enum) {
    // The API doesn't promise the letter case of an enum's values, so case is not held against them.
    const fold = (v: unknown) => (typeof v === "string" ? v.toLowerCase() : v);
    if (!(schema.enum as unknown[]).some((e) => fold(e) === fold(value))) return [`${path} is not one of the allowed values`];
  }
  if (schema.type) {
    const types = ([] as string[]).concat(schema.type as string | string[]);
    const t = typeOf(value);
    if (!types.includes(t) && !(t === "integer" && types.includes("number"))) return [`${path} must be ${types.join(" or ")}`];
  }
  if (typeof value === "number") {
    if (typeof schema.minimum === "number" && value < schema.minimum) out.push(`${path} must be at least ${schema.minimum}`);
    if (typeof schema.maximum === "number" && value > schema.maximum) out.push(`${path} must be at most ${schema.maximum}`);
  }
  if (typeof value === "string" && schema.format === "date" && !isDate(value)) out.push(`${path} must be a date, YYYY-MM-DD`);
  if (Array.isArray(value)) {
    if (typeof schema.minItems === "number" && value.length < schema.minItems) out.push(`${path} must have ${schema.minItems} items`);
    if (typeof schema.maxItems === "number" && value.length > schema.maxItems) out.push(`${path} must have at most ${schema.maxItems} items`);
    if (schema.items) value.forEach((item, i) => out.push(...problems(item, schema.items as Schema, `${path}[${i}]`)));
  }
  if (value && typeof value === "object" && !Array.isArray(value) && schema.properties) {
    const props = schema.properties as Record<string, Schema>;
    for (const key of (schema.required as string[]) ?? []) if (!(key in value)) out.push(`${path}.${key} is missing`);
    for (const [key, v] of Object.entries(value)) {
      if (!props[key]) {
        if (schema.additionalProperties === false) out.push(`${path}.${key} is not a field`);
        continue;
      }
      out.push(...problems(v, props[key], `${path}.${key}`));
    }
  }
  return out;
}

export type Card = Record<string, unknown> & { group: GroupId; tactics: { id: string }[]; hard_tactics: string[] };

/** Ids written in another letter case are put back in the schema's own, so the page can look them up. */
function normalise(value: unknown, schema: Schema): unknown {
  if (schema.anyOf) {
    const fits = (schema.anyOf as Schema[]).find((s) => problems(value, s).length === 0);
    return fits ? normalise(value, fits) : value;
  }
  if (schema.enum && typeof value === "string")
    return (schema.enum as unknown[]).find((e) => typeof e === "string" && e.toLowerCase() === value.toLowerCase()) ?? value;
  if (Array.isArray(value) && schema.items) return value.map((v) => normalise(v, schema.items as Schema));
  if (value && typeof value === "object" && schema.properties) {
    const props = schema.properties as Record<string, Schema>;
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, props[k] ? normalise(v, props[k]) : v]));
  }
  return value;
}

/** The checks the schema can't express: the group's own tactics, each once. */
function groupProblems(card: Card): string[] {
  const allowed = TACTICS_FOR[card.group] ?? TACTIC_IDS;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const t of card.tactics ?? []) {
    if (!allowed.includes(t.id as TacticId)) out.push(`card.tactics has ${t.id}, which this group's material does not use`);
    if (seen.has(t.id)) out.push(`card.tactics has ${t.id} twice`);
    seen.add(t.id);
  }
  for (const t of card.hard_tactics ?? []) if (!allowed.includes(t as TacticId)) out.push(`card.hard_tactics has ${t}, which this group's material does not use`);
  const levels = ((card.personas as { level: number }[]) ?? []).map((p) => p.level).join(",");
  if (Array.isArray(card.personas) && card.personas.length === 3 && levels !== "1,2,3") out.push("card.personas must be levels 1, 2 and 3, in order");
  return out;
}

/** Every problem with a whole card; none means it can be kept. */
export function checkCard(card: unknown): string[] {
  const found = problems(card, CARD_SCHEMA);
  return found.length ? found : groupProblems(card as Card);
}

/**
 * A group's card before anything is known: its tactics not yet taught, no milestones, nothing counted.
 * A first save merges onto it, so it need only send what it knows (at least stage, beginner and next).
 */
export function freshCard(group: GroupId, startedAt: string): Record<string, unknown> {
  return {
    v: 1,
    group,
    started_at: startedAt,
    lessons: [],
    stopped_in: { kind: "none", id: null, progress: "not_started" },
    tactics: TACTICS_FOR[group].map((id) => ({
      id,
      status: "not_taught",
      hits: 0,
      chances: 0,
      passes_in_row: 0,
      passes_needed: passesNeeded(id),
      sets_in_row: BY_SETS.includes(id) ? 0 : null,
    })),
    hard_tactics: [],
    last_round: null,
    on_topic: null,
    personas: [1, 2, 3].map((level) => ({ level, passed: false })),
    milestones: { street_ready: null, capable: null, master: null },
    rapid_fire: null,
    real_conversations: 0,
    coaching: { passes_in_row: 0, trainees_debriefed: 0 },
    bridge: { gospel_in_row: 0, crossing_hits_last5: 0, full_passes: 0 },
    passages: [],
    new_objections: [],
  };
}

/** Entries of `patch` replace those of `base` with the same id; new ones are added; the group's order is kept. */
function mergeById(base: unknown, patch: unknown, order: readonly string[]): unknown {
  if (!Array.isArray(patch)) return patch;
  const byId = new Map<string, unknown>();
  for (const e of Array.isArray(base) ? base : []) byId.set(String((e as { id?: unknown }).id), e);
  for (const e of patch) byId.set(String((e as { id?: unknown }).id), e);
  const rank = (id: string) => (order.indexOf(id) < 0 ? order.length : order.indexOf(id));
  return [...byId.entries()].sort((a, b) => rank(a[0]) - rank(b[0])).map(([, e]) => e);
}

/**
 * A save's fields merged onto the group's newest card: each field sent replaces the old one, except
 * tactics and lessons, merged by id. `v`, `group` and `started_at` stay the site's. Nothing is checked here.
 */
export function mergeCard(base: Record<string, unknown>, patch: Record<string, unknown>, objections: Objection[] = []): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  // New objections are added to those on the card, each once.
  if (objections.length) {
    const had = Array.isArray(base.new_objections) ? (base.new_objections as Objection[]) : [];
    const known = new Set(had.map((o) => String(o?.text).trim().toLowerCase()));
    out.new_objections = [...had, ...objections.filter((o) => !known.has(String(o?.text).trim().toLowerCase()))];
  }
  for (const [key, value] of Object.entries(patch ?? {})) {
    if (key === "v" || key === "group" || key === "started_at") continue;
    if (key === "tactics") out.tactics = mergeById(base.tactics, value, TACTIC_IDS);
    else if (key === "lessons") out.lessons = mergeById(base.lessons, value, LESSON_IDS);
    else out[key] = value;
  }
  return normalise(out, CARD_SCHEMA) as Record<string, unknown>;
}

/** Two saves in one turn are one save: the later card's words, and both sets of fields in order. */
export function combineSaves(a: CardSave, b: CardSave): CardSave {
  const fields: Record<string, unknown> = { ...a.fields };
  for (const [key, value] of Object.entries(b.fields)) {
    if (key === "tactics") fields.tactics = mergeById(fields.tactics, value, TACTIC_IDS);
    else if (key === "lessons") fields.lessons = mergeById(fields.lessons, value, LESSON_IDS);
    else fields[key] = value;
  }
  return { card: b.card ?? a.card, fields, objections: [...(a.objections ?? []), ...(b.objections ?? [])] };
}

export interface Objection {
  text: string;
  seen: string;
}

/** What the coach's save tools asked for in a turn: the written card if it changed, the fields that changed, and new objections. */
export interface CardSave {
  card?: string;
  fields: Record<string, unknown>;
  objections?: Objection[];
}

/** A day as YYYY-MM-DD in a time zone; UTC when the zone is unknown. */
export function dayIn(at: Date | number, zone: string): string {
  const d = typeof at === "number" ? new Date(at) : at;
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

/** A time zone the browser named, if it is one; else UTC. */
export function zoneOf(given: unknown): string {
  if (typeof given !== "string" || !given || given.length > 64) return "UTC";
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: given });
    return given;
  } catch {
    return "UTC";
  }
}
