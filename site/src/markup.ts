// Markup a model sometimes writes into its words: text of a tool call ("</parameter></invoke>") or a garbled end
// mark ("</responsive>", "</é>"), never spoken or saved. The member's own marks (<member>, </member>) are left
// for the page, which reads them.

const TAG = /<\/?(?!member>)[A-Za-z\u00C0-\u024F_:][^<>\n]{0,40}>/gi;
const MAY_BECOME_TAG = /^<\/?(?:[A-Za-z\u00C0-\u024F_:][^<>\s]{0,40})?$/;

export function withoutToolMarkup(text: string): string {
  return text.replace(TAG, "");
}

export function toolMarkupFilter(say: (text: string) => void) {
  let held = "";
  return {
    push(delta: string) {
      let text = held + delta;
      held = "";
      const lt = text.lastIndexOf("<");
      if (lt >= 0 && MAY_BECOME_TAG.test(text.slice(lt))) {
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
