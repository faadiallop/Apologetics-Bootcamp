// What a round's turns came to, read without a model: from the site's own log line for each turn
// (src/index.ts, "The server's log of a turn") and from the usage it recorded in its database.
// Nothing that was said is in either.

/**
 * A reader for the site's output, to be fed what it prints, piece by piece. It calls onTurn with
 * each turn's log line, parsed. A line cut short is skipped.
 */
export function turnLogReader(onTurn) {
  let rest = "";
  return (chunk) => {
    const lines = (rest + chunk).split("\n");
    rest = lines.pop();
    for (const line of lines) {
      const at = line.indexOf('{"event":"turn');
      if (at < 0) continue;
      try { onTurn(JSON.parse(line.slice(at))); } catch { /* cut short */ }
    }
  };
}

/**
 * The script checks for a round that must reach a practice conversation.
 *   logged: the site's log line for each turn, in order. The coach marks where a practice
 *     conversation begins and ends (`round`), and a turn inside one carries `in_round`.
 *   cardSaved: whether the session has a card the coach saved in it.
 */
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

/** How long each turn made him wait, in one line for the summary. */
export function waits(logged) {
  if (!logged.length) return "";
  const ms = (n) => (typeof n === "number" ? String(n) : "none");
  const first = logged.map((t) => ms(t.first_word_ms));
  const known = logged.map((t) => t.first_word_ms).filter((n) => typeof n === "number").sort((a, b) => a - b);
  const median = known.length ? known[Math.floor((known.length - 1) / 2)] : null;
  return `First word, each turn (ms): ${first.join(", ")}. Median ${ms(median)}, longest ${ms(known.at(-1))}.`;
}
