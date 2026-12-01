import { readFileSync } from "node:fs";
import { defineConfig } from "vitest/config";

// The Worker bundles the skill's Markdown files as text (wrangler.jsonc, "rules"). The tests read
// them the same way, so that they can build the very request the site sends for the coach.
export default defineConfig({
  plugins: [
    {
      name: "markdown-as-text",
      enforce: "pre",
      load(id) {
        if (id.endsWith(".md")) return `export default ${JSON.stringify(readFileSync(id, "utf8"))};`;
      },
    },
  ],
});
