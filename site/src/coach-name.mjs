// Which coaches there are (blueprint #391): what a setting (coach.json) may hold, and the name by which a coach is
// given for one run, such as haiku:low:no-thinking:helps. Plain JavaScript, so that the commands read it as the site does.

/** The names that stand for the models in the site's price list (src/pricing.ts). */
const MODELS = { haiku: "claude-haiku-5-5", sonnet: "claude-sonnet-5-5" };
const EFFORTS = ["low", "medium", "high"];
const NAME = /^(haiku|sonnet):(low|medium|high)(:no-thinking)?(:helps)?$/;

/** The coach, if it can be asked; else an error that says why, before anything is asked. */
export function checkCoach(coach) {
  const { model, effort, thinking, helps } = coach ?? {};
  if (typeof model !== "string" || !model || !EFFORTS.includes(effort) || typeof thinking !== "boolean" || typeof helps !== "boolean")
    throw new Error(`Not a coach: ${JSON.stringify(coach)}. It takes a model, an effort (${EFFORTS.join(", ")}), thinking and helps (true or false).`);
  // Sonnet 5.5 answers a request with its thinking off with an error.
  if (!thinking && model.startsWith(MODELS.sonnet)) throw new Error(`${model} refuses to have its thinking turned off.`);
  return { model, effort, thinking, helps };
}

export const isHaiku = ({ model }) => model.startsWith(MODELS.haiku);

/** The coach that a name stands for. */
export function coachNamed(name) {
  const found = NAME.exec(String(name));
  if (!found) throw new Error(`Not a coach's name: "${name}". It is haiku or sonnet, then :low, :medium or :high, then :no-thinking and :helps where they are wanted.`);
  const [, model, effort, noThinking, helps] = found;
  return checkCoach({ model: MODELS[model], effort, thinking: !noThinking, helps: Boolean(helps) });
}

/** A coach as a command and a report say it: in a name's form. */
export function coachSaid({ model, effort, thinking, helps }) {
  const short = Object.keys(MODELS).find((name) => MODELS[name] === model) ?? model;
  return `${short}:${effort}${thinking ? "" : ":no-thinking"}${helps ? ":helps" : ""}`;
}
