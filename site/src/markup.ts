// Text of a tool call that a model sometimes writes into its words ("</parameter></invoke>"): never spoken or
// saved. The member's own marks (<member>) are left for the page, which reads them.

const NAMES = ["parameter", "invoke", "function_calls", "antml:"];
const TAG = /<\/?(?:parameter|invoke|function_calls|antml:[\w-]+)\b[^>]*>/gi;

export function withoutToolMarkup(text: string): string {
  return text.replace(TAG, "");
}

function mayBecomeTag(tail: string): boolean {
  const t = tail.toLowerCase().replace(/^<\/?/, "");
  return NAMES.some((n) => n.startsWith(t) || t.startsWith(n));
}

export function toolMarkupFilter(say: (text: string) => void) {
  let held = "";
  return {
    push(delta: string) {
      let text = held + delta;
      held = "";
      const lt = text.lastIndexOf("<");
      if (lt >= 0 && !text.slice(lt).includes(">") && mayBecomeTag(text.slice(lt))) {
        held = text.slice(lt);
        text = text.slice(0, lt);
      }
      const out = withoutToolMarkup(text);
      if (out) say(out);
    },
    flush() {
      const out = withoutToolMarkup(held);
      held = "";
      if (out) say(out);
    },
  };
}
