import { isDeepStrictEqual } from "node:util";

// The free check's comparison (blueprint #391, C13): what the local copy's request, as Claude Code sends it, holds
// that the live site's request does not. Everything is compared but the differences written here, each taken out only
// in the form seen: on Dec 24, 2026, and again with 2.1.353.
// - Claude Code's billing line and its line "You are a Claude agent", among the instructions.
// - The bridge's own sentence that names the tools, at the end of the instructions.
// - Two messages that Claude Code adds: an empty one that carries the effort, and a note on its environment.
// - The mcp__coach__ prefix on the tools' names, their order, one stand-in tool, and tools not marked strict.
// - The most the model may write: 128,000 tokens against 16,000.
// - How its thinking is shown, and a setting that keeps all of it, both only while thinking is on.
// - Where the cache marks stand.
// - metadata, by which Claude Code names its device and session. The model is given none of it.
// Words are compared, not how they are cut into blocks.

type Request = { [key: string]: any };

const BILLING = /^x-anthropic-billing-header: [^\n]*$/;
const AGENT = "You are a Claude agent, built on Anthropic's Claude Agent SDK.";
const STAND_IN = "DeferredToolPlaceholder";
const PREFIX = "mcp__coach__";
const KEEPS_THINKING = { edits: [{ type: "clear_thinking_20251015", keep: "all" }] };

const words = (text: string) => text.split(/\s+/).filter(Boolean).join(" ");
const unmarked = ({ cache_control: _, ...rest }: Request) => rest;
/** A message's or the instructions' words. A block that is not text is kept whole, so that it shows. */
const said = (content: string | Request[]) =>
  words(typeof content === "string" ? content : content.map((b) => (b.type === "text" ? b.text : JSON.stringify(b))).join("\n"));
const turn = ({ content, ...rest }: Request) => ({ ...rest, content: said(content) });
const byName = (tools: Request[]) => [...tools].sort((a, b) => a.name.localeCompare(b.name));

function liveForm({ system, messages, tools, cache_control: _, ...rest }: Request): Request {
  return { ...rest, instructions: said(system), turns: messages.map(turn), tools: byName(tools.map(unmarked).map(({ strict: _strict, ...t }: Request) => t)) };
}

function localForm(request: Request, live: Request): Request {
  const { system, messages, tools, metadata: _, cache_control: __, thinking, context_management, ...rest } = request;
  const on = thinking && thinking.type !== "disabled";
  const { display: _display, ...hidden } = thinking ?? {};

  const blocks = (system as Request[]).map((b) => b.text).filter((text) => !BILLING.test(text) && text !== AGENT);
  const sentence = words(`On this copy of the site the tools are named ${live.tools.map((t: Request) => PREFIX + t.name).join(", ")}.`);
  const instructions = said(blocks.join("\n\n"));

  // Each of the two added messages is taken out once, and only in the form seen.
  let carrier = false, note = false;
  const turns = (messages as Request[]).filter(({ role, content, output_config, ...more }) => {
    if (role !== "system" || Object.keys(more).length) return true;
    if (!carrier && content.length === 0 && isDeepStrictEqual(output_config, request.output_config)) return !(carrier = true);
    if (!note && !output_config && content.length === 1 && content[0].text?.startsWith("# Environment\n")) return !(note = true);
    return true;
  });

  let standIn = false;
  const own = (tools as Request[]).filter((t) => standIn || t.name !== STAND_IN || !(standIn = true))
    .map(unmarked).map((t) => ({ ...t, name: t.name.startsWith(PREFIX) ? t.name.slice(PREFIX.length) : `${t.name} (not the coach's)` }));

  return {
    ...rest,
    thinking: on ? hidden : thinking,
    ...(context_management && !(on && isDeepStrictEqual(context_management, KEEPS_THINKING)) ? { context_management } : {}),
    ...(rest.max_tokens === 128000 && live.max_tokens === 16000 ? { max_tokens: live.max_tokens } : {}),
    instructions: instructions.endsWith(" " + sentence) ? instructions.slice(0, -sentence.length - 1) : instructions,
    turns: turns.map(turn),
    tools: byName(own),
  };
}

/** The parts of the two requests that differ, by name; none when they differ only as written above. */
export function differences(live: Request, local: Request): string[] {
  const a = liveForm(live), b = localForm(local, live);
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((key) => !isDeepStrictEqual(a[key], b[key])).sort();
}
