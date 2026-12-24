import { STOCK, brief, faultsIn, readMove, recordOf, redo, refuseMove, talk } from "./versions.mjs";
import { cameAfter } from "./ask.mjs";

/** One line of a version, as the website would have him say it. asking(system, prompt) puts one question. first and whole
 *  are the milliseconds until his first word could be heard and until his line is complete, a line asked for again
 *  included. again: why the website had him write it again. */
export async function sayLine(version, given, asking) {
  const { moment, material, callsThem = () => false } = given;
  const record = recordOf(moment.lines, material);
  const system = brief({ version, ...given });
  const prompt = talk(moment.lines, version, record);
  const again = [];
  let waited = 0, usd = 0, ask = prompt;
  for (let tries = 0; tries < 2; tries++) {
    let out;
    try { out = await asking(system, ask); } catch (error) { error.usd = (error.usd ?? 0) + usd; throw error; }
    usd += out.usd;
    if (version === "brief") return { line: out.text.trim(), move: "", first: cameAfter(out.heard, 0), whole: out.end, usd, again };
    const move = readMove(out.text);
    const refused = move ? refuseMove(move.codes, record, material) : "You named no move.";
    // The website knows a refused move as soon as the tag has come, and need not wait for the words.
    const tagLength = move ? out.text.length - move.rest.length : 0;
    const line = (move?.rest ?? out.text.replace(/<\/?move>/gi, "")).trim();
    if (refused) {
      waited += cameAfter(out.heard, tagLength);
      again.push(refused);
      ask = `${prompt}\n\nYour last try can't stand: ${refused} Choose another move.\n\nYour next words:`;
      continue;
    }
    const faults = version === "checked" ? faultsIn(line, { moment, material, ungiven: callsThem(line) }) : [];
    if (faults.length) {
      waited += out.end;
      again.push(...faults);
      ask = prompt + redo(line, faults);
      continue;
    }
    return { line, move: move.codes.join(" "), first: waited + (version === "checked" ? out.end : cameAfter(out.heard, tagLength)), whole: waited + out.end, usd, again };
  }
  return { line: STOCK, move: "unsure", first: waited, whole: waited, usd, again, stock: true };
}

/** Notes when the member's first and last words came. The site's filter gives out his closing mark only when Claude Code has
 *  stopped, so a piece that holds no word moves neither time. */
export function wordTimes(now = Date.now) {
  const times = { first: 0, end: 0 };
  return { times, say: (text) => { if (/\p{L}/u.test(text.replace(/<\/?m?e?m?b?e?r?>?/g, ""))) { times.end = now(); times.first ||= times.end; } } };
}

/** The member's own words in a turn of today's coach, who may end the practice after them and coach. */
export const memberWords = (reply) => ([...reply.matchAll(/<member>([\s\S]*?)(?:<\/member>|$)/g)].map((m) => m[1]).join(" ") || reply).trim();

export const median = (numbers) => {
  const s = [...numbers].sort((a, b) => a - b);
  return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : 0;
};

/** The table of the trial: for each version, how many lines, how many broke no rule, how many gave an
 *  answer where his material has one, how many held on both counts, and the times. said: [{ version, hasRow, verdict, faults, first, whole, usd, again, stock }]. */
export function tally(said, rules) {
  return [...new Set(said.map((s) => s.version))].map((version) => {
    const mine = said.filter((s) => s.version === version);
    const read = mine.filter((s) => s.verdict);
    const kept = (s) => rules.every((r) => !s.verdict[r]);
    // What the trial goes by: he broke no rule, and where his material has an answer to their words he gave one.
    const held = (s) => kept(s) && (s.verdict.answers || !s.hasRow);
    return {
      version, lines: mine.length, read: read.length,
      kept: read.filter(kept).length,
      held: read.filter(held).length,
      withRow: read.filter((s) => s.hasRow).length, answeredRow: read.filter((s) => s.hasRow && s.verdict.answers).length,
      broke: Object.fromEntries(rules.map((r) => [r, read.filter((s) => s.verdict[r]).length])),
      byCode: mine.filter((s) => s.faults.length).length,
      first: median(mine.map((s) => s.first)), slowest: Math.max(0, ...mine.map((s) => s.first)), whole: median(mine.map((s) => s.whole)),
      again: mine.filter((s) => s.again.length).length, stock: mine.filter((s) => s.stock).length, usd: mine.reduce((n, s) => n + s.usd, 0),
    };
  });
}

/** The moments in turn across the groups, so that a trial its cap stops has asked each group about as much. */
export function inTurn(moments) {
  const seen = {};
  return moments.map((m) => [m, (seen[m.group] = (seen[m.group] ?? 0) + 1)]).sort((a, b) => a[1] - b[1]).map(([m]) => m);
}
