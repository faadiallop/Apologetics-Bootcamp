// What a round's turns came to, read without a model: from the site's own log line for each turn
// (src/index.ts, "The server's log of a turn") and from the usage it recorded in its database.
// Nothing that was said is in either.

// The most the router may write (the router's call in src/anthropic.ts). An answer that used all
// of it was cut off at that limit and could not be read, so the site let the member speak.
export const ROUTER_MAX_TOKENS = 1000;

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
 *   transcript: the round's lines, the site's with the route the turn was given, if any.
 *   logged: the site's log line for each turn, in order.
 *   routerTokens: what each of the router's answers cost in output tokens, from its usage.
 */
export function practiceChecks(transcript, logged, routerTokens) {
  const checks = [];
  const check = (name, pass, detail) => checks.push({ name, pass: Boolean(pass), detail });
  const replies = transcript.filter((l) => l.speaker === "site");
  const routes = replies.map((l) => l.route).filter(Boolean);

  check("A practice conversation began", routes.length > 0,
    routes.length ? `${routes.length} turns were routed` : "no turn was routed: the coach answered every turn");

  const unread = logged.filter((t) => t.router_unread).length;
  const cut = routerTokens.filter((n) => n >= ROUTER_MAX_TOKENS).length;
  check("Every turn in the round was routed", routes.length > 0 && unread === 0 && cut === 0,
    `${routerTokens.length} router answers, output tokens ${routerTokens.join(", ") || "none"}; `
      + `${cut} cut off at ${ROUTER_MAX_TOKENS}; ${unread} logged as unread`);

  // The reply that gave the leaving line, and the one to his next turn: that turn should close it.
  const leaving = replies.findIndex((l) => l.route === "member-leaving");
  const after = leaving < 0 ? [] : replies.slice(leaving + 1).map((l) => l.route ?? "coach");
  check("The round closed on his first turn after the member's leaving line", after[0] === "close",
    leaving < 0 ? `the member gave no leaving line; routes: ${routes.join(", ") || "none"}`
      : `after the leaving line: ${after.join(", ") || "nothing"}`);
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
