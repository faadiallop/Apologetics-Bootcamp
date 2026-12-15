// The skill's counting rule ("Clear it"), in one place.
export const BY_SETS = ["finding_the_flaws", "experts_and_facts"];
export const NEEDED = { questions_that_make_the_point: 3 };
export const needed = (drill) => NEEDED[drill] ?? 2;

// From a whole list of results (true = pass), oldest first.
export function fromResults(drill, results) {
  if (!BY_SETS.includes(drill)) {
    let inRow = 0;
    for (const r of results) inRow = r ? inRow + 1 : 0;
    return { by: "rounds", inRow, needed: needed(drill), cleared: inRow >= needed(drill) };
  }
  const sets = [];
  for (let i = 0; i < results.length; i += 3) sets.push(results.slice(i, i + 3));
  const current = sets.length && sets[sets.length - 1].length < 3 ? sets.pop() : [];
  let inRow = 0;
  for (const s of sets) inRow = s.filter(Boolean).length >= 2 ? inRow + 1 : 0;
  return { by: "sets", inRow, needed: 3, cleared: inRow >= 3, sets, current };
}
