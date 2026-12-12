import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync("public/index.html", "utf8");

describe("the \"gone\" class on #choose, which the site round waits on", () => {
  it("is switched by showView, so the site round can tell when home is shown", () => {
    expect(page).toMatch(/function showView\(id\) \{[^}]*\$\("choose"\)\.classList\.toggle\("gone", id !== "choose"\)/s);
  });
  it("is the class the site round waits on", () => {
    expect(readFileSync("rounds/screens.mjs", "utf8")).toContain("#choose:not(.gone)");
    expect(readFileSync("rounds/bare-browser.mjs", "utf8")).toContain('classList.contains("gone")');
  });
});

describe("what the page keeps true for the people using it", () => {
  it("keeps the home heading in the page for screen readers, hidden only by clipping", () => {
    expect(page.match(/<div class="home-head">((?:(?!<\/div>)[^])*)<\/div>/)?.[1] ?? "").toMatch(/<h1\b/);
    const rule = page.match(/#choose \.home-head \{([^}]*)\}/)?.[1] ?? "";
    expect(rule).toContain("clip-path");
    expect(rule).not.toMatch(/display\s*:\s*none|visibility\s*:\s*hidden/);
  });
  it("switches the mute button's name and its label from one condition", () => {
    expect(page).toContain('$("mute").setAttribute("aria-label", muted ? "Unmute" : "Mute")');
    expect(page).toContain('$("mute-cap").textContent = muted ? "Unmute" : "Mute"');
  });
  it("keeps the centre button, hidden but not removed, while it has focus", () => {
    expect(page).toContain('focused = document.activeElement === centre');
    expect(page).toContain("if (!kind && focused) kind = live.centre;");
    expect(page).not.toMatch(/centre\.remove\(|\$\("centre"\)\.remove\(/);
  });
  it("tries the voice detector afresh after one could not be made", () => {
    expect(page).toContain("ears.catch(() => { ears = null; });");
  });
  it("replaces the reset screen with the path, so Back never returns to a reset already done", () => {
    expect(page).toContain("if (location.hash === `#reset/${g}`) location.replace(`#path/${g}`);");
    expect(page).not.toMatch(/location\.hash\s*=\s*`#path\/\$\{g\}`/);
  });
});
