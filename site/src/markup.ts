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

// A label a model writes before the scene of a practice ("Scene:", "**Setting:**"): a person would not say it aloud
// (blueprint #511, C8). Only the start of the opening is read for it.
const LABEL = /^\s*(?:\*\*|__|\*|_)?\s*(?:Scene|Setting|Setup)\s*(?:\*\*|__|\*|_)?\s*[:–—-]\s*(?:\*\*|__|\*|_)?\s*/i;
const LABEL_ROOM = 16;

export const withoutLabel = (text: string) => text.replace(LABEL, "");

/** Passes on what is said, less a label at its very start. It holds the first few words until it can tell. */
export function labelFilter(say: (text: string) => void) {
  let held = "";
  let decided = false;
  const decide = () => {
    decided = true;
    const out = withoutLabel(held);
    held = "";
    if (out) say(out);
  };
  return {
    push(delta: string) {
      if (decided) return say(delta);
      held += delta;
      if (held.length >= LABEL_ROOM) decide();
    },
    flush() {
      if (!decided) decide();
    },
  };
}
