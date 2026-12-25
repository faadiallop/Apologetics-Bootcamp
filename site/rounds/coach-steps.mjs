// The record of the coach's steps that the coach bridge keeps (local/coach-bridge.mjs, GET /trace), set out for a
// round's report: each time the site asked the coach, what it sent last, what he said and called, and what the
// site answered, in order. The report shows the last few times in full, since a practice fails or passes at its end.

const quote = (text) => `"${String(text ?? "").replace(/"/g, "'")}"`;

export function coachCalls(steps) {
  const calls = [];
  const byRun = new Map();
  for (const step of Array.isArray(steps) ? steps : []) {
    let call = byRun.get(step.run);
    if (!call) {
      call = { run: step.run, began: step.at, steps: [] };
      byRun.set(step.run, call);
      calls.push(call);
    }
    call.steps.push(step);
  }
  return calls;
}

export function stepLine(step, began) {
  const at = `+${((step.at - began) / 1000).toFixed(1)}s`;
  switch (step.kind) {
    case "start":
      return `${at} the site asked him${step.part === "coach" ? " as the coach" : ""}, with ${step.messages} messages${step.resumed ? " (his session resumed)" : ""}; the last: ${quote(step.last)}`;
    case "began":
      return `${at} the model began, with ${step.with} (${step.cached} tokens read from the cache, ${step.wrote} written to it, ${step.fresh} neither)`;
    case "text":
      return `${at} he said${step.coach ? "" : " (the member's words only)"}: ${quote(step.said)}`;
    case "tool":
      return `${at} he called ${step.name}${step.claim ? ` on ${quote(step.claim)}, bank row ${step.row}` : ""}${step.worked ? ` with ${quote(step.worked)} as the line that worked` : ""}`
        + (step.refused === true ? ", and the site refused it as too early" : step.refused === false ? ", and the site took it" : "")
        + (step.last ? "; the site ends his turn after this message" : "");
    case "check":
      return `${at} the answer check on the claim gave ${step.answer}${step.reply ? `: "${String(step.reply).slice(0, 600)}"` : ""}`;
    case "fit":
      return `${at} the fit check, asked whether his answer is one to ${quote(step.claim)}, said ${step.said}`;
    case "reply":
      return `${at} the tool ${step.name} answered: ${quote(step.text)}`;
    case "end":
      return `${at} Claude Code stopped ${step.stopped} (exit ${step.code}, ${step.stop_reason})`;
    default:
      return `${at} ${step.kind}`;
  }
}

export function coachStepsReport(steps, last = 6) {
  if (!Array.isArray(steps)) return ["The coach bridge gave no record of his steps."];
  const calls = coachCalls(steps);
  if (!calls.length) return ["The coach bridge recorded no steps."];
  const shown = calls.slice(-last);
  const lines = [];
  if (calls.length > shown.length) lines.push(`The site asked the coach ${calls.length} times; the last ${shown.length} follow.`, "");
  shown.forEach((call, i) => {
    lines.push(`${calls.length - shown.length + i + 1}.`);
    for (const step of call.steps) lines.push(`    - ${stepLine(step, call.began)}`);
  });
  return lines;
}
