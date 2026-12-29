export function turnLogReader(onTurn, events = '{"event":"turn') {
  let rest = "";
  return (chunk) => {
    const lines = (rest + chunk).split("\n");
    rest = lines.pop();
    for (const line of lines) {
      const at = line.indexOf(events);
      if (at < 0) continue;
      try { onTurn(JSON.parse(line.slice(at))); } catch {}
    }
  };
}

export function practiceChecks(logged, cardSaved) {
  const checks = [];
  const check = (name, pass, detail) => checks.push({ name, pass: Boolean(pass), detail });
  const marks = logged.map((t) => t.round ?? (t.in_round ? "in round" : "coach"));
  const began = logged.findIndex((t) => t.round === "started");
  const ended = logged.findIndex((t, i) => i > began && typeof t.round === "string" && t.round.startsWith("ended"));

  check("A practice conversation began", began >= 0,
    began >= 0 ? `at turn ${began + 1} of ${logged.length}` : `no turn was marked as beginning one; turns: ${marks.join(", ") || "none"}`);
  check("It went on for more than one turn", began >= 0 && logged.slice(began + 1).some((t) => t.in_round),
    `turns: ${marks.join(", ") || "none"}`);
  check("It closed, and the coach said how", began >= 0 && ended >= 0,
    began >= 0 && ended >= 0 ? `at turn ${ended + 1}: ${logged[ended].round}` : "no turn after its beginning was marked as ending it");
  const cut = logged.filter((t) => t.cut_off).length;
  check("No reply and no card was cut off", cut === 0, `${cut} of ${logged.length} turns ran out of room`);
  check("The coach saved his card", cardSaved, cardSaved ? "the session has a card" : "the session has no card");
  return checks;
}

/** How long after the trainee's last words the coaching began, for each turn that ended a practice. */
export const coachingWaits = (logged) => logged.filter((t) => typeof t.coaching_ms === "number").flatMap((t) => [`The coaching began ${t.coaching_ms} ms after the trainee's last words reached the site.`, ""]);

export function waits(logged) {
  if (!logged.length) return "";
  const ms = (n) => (typeof n === "number" ? String(n) : "none");
  const first = logged.map((t) => ms(t.first_word_ms));
  const known = logged.map((t) => t.first_word_ms).filter((n) => typeof n === "number").sort((a, b) => a - b);
  const median = known.length ? known[Math.floor((known.length - 1) / 2)] : null;
  return `First word, each turn (ms): ${first.join(", ")}. Median ${ms(median)}, longest ${ms(known.at(-1))}.`;
}

/** The median, and the time that nine replies in ten stay within, or null where no turn gave one. */
function spread(times) {
  const known = times.filter((n) => typeof n === "number").sort((a, b) => a - b);
  return known.length ? { median: known[Math.floor((known.length - 1) / 2)], p90: known[Math.ceil(known.length * 0.9) - 1] } : null;
}

/** What a round's report says of its coach (blueprint #391): from the site's log of each turn, and of each coaching it
 *  made ready, which asks the coach too. */
export function figures(turns, made = []) {
  const all = [...turns, ...made];
  const sizes = all.map((t) => t.largest_request_tokens).filter((n) => typeof n === "number");
  return {
    models: [...new Set(all.flatMap((t) => t.coach_models ?? []))],
    largest_request_tokens: sizes.length ? Math.max(...sizes) : null,
    first_word_ms: spread(turns.map((t) => t.first_word_ms)),
    first_sentence_ms: spread(turns.map((t) => t.first_sentence_ms)),
  };
}

export function figuresReport({ coach, cost_usd, figures: f }) {
  const time = (name, s) => `- ${name}: ${s ? `median ${s.median} ms, nine replies in ten within ${s.p90} ms` : "none"}`;
  return [
    `- Coach asked for: \`${coach}\``,
    `- Answered as the coach: ${f.models.length ? f.models.map((m) => `\`${m}\``).join(", ") : "none"}`,
    `- Cost: ${cost_usd === undefined ? "not read" : `$${cost_usd.toFixed(2)}`}`,
    `- Largest request: ${f.largest_request_tokens === null ? "none" : `${f.largest_request_tokens} tokens in`}`,
    time("First word", f.first_word_ms),
    time("First whole sentence", f.first_sentence_ms),
  ];
}
