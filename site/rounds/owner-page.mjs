// The owner's page in a real browser, with made-up answers from the site: how long they wait for the coach
// (blueprint #553, C21). Run: node owner-page.mjs. Free.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "public", "admin.html"), "utf8");
const HEADING = "How long they wait for the coach";

const usd = { you_today: 1, you_month: 2, site_today: 3, site_month: 4 };
const before = { replies: 540, median_ms: 3300, p90_ms: 4400 };
const answers = {
  "/api/signin": { name: "Owner", owner: true },
  "/api/status": { owner: true, paused: false, spent_usd: usd, limits_usd: usd },
  "/api/admin/users": { users: [] },
  "/api/admin/signins": { signins: [] },
  "/api/admin/own-answers": { answers: [] },
};

const browser = await chromium.launch();
let failed = 0;
const check = (ok, name, got) => { if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "\n      got: " + JSON.stringify(got)}`); };

// The page, signed in by the owner's own typing, and what it shows under the heading. `waits` null: the site can't read them.
async function shown(waits, width = 1280) {
  const page = await browser.newPage({ viewport: { width, height: 800 } });
  page.on("pageerror", (e) => console.log("  pageerror:", e.message));
  await page.route("**/*", (route) => {
    const { pathname } = new URL(route.request().url());
    const json = (status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (pathname === "/admin") return route.fulfill({ contentType: "text/html", body: html });
    if (pathname === "/api/admin/waits") return waits ? json(200, { waits }) : json(500, { error: "Something went wrong." });
    return answers[pathname] ? json(200, answers[pathname]) : route.fulfill({ status: 404, body: "" });
  });
  await page.goto("http://bootcamp.test/admin");
  await page.fill("#token", "o".repeat(40));
  await page.click("#signin button");
  await page.waitForSelector("#app", { state: "visible" });
  const heading = page.getByRole("heading", { name: HEADING });
  const got = {
    heading: await heading.isVisible(),
    // The lines a reader sees between this heading and the next.
    lines: (await heading.count())
      ? await heading.evaluate((h) => h.nextElementSibling.innerText.split("\n").map((l) => l.trim()).filter(Boolean))
      : [],
    wider: await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
  };
  await page.close();
  return got;
}

const many = {
  training: { live: { replies: 212, median_ms: 3100, p90_ms: 4200 }, before },
  practice: { live: { replies: 100, median_ms: 2060, p90_ms: 2960 }, before: null },
};
const lines = [
  "Training: 3.1 seconds, and over 4.2 for one reply in ten (212 replies). The version before: 3.3 and 4.4 (540 replies).",
  "Practice: 2.1 seconds, and over 3.0 for one reply in ten (100 replies).",
];
for (const width of [1280, 360]) {
  const got = await shown(many, width);
  check(got.heading, `the heading shows, ${width}px wide`, got);
  check(JSON.stringify(got.lines) === JSON.stringify(lines), `a line for training and one for practice, ${width}px wide`, got.lines);
  check(!got.wider, `nothing runs off the side, ${width}px wide`, got);
}

const few = await shown({ training: { live: { replies: 12 }, before }, practice: { live: { replies: 0 }, before: null } });
check(JSON.stringify(few.lines) === JSON.stringify([
  "Training: 12 replies so far, too few to say. The version before: 3.3 and 4.4 (540 replies).",
  "Practice: 0 replies so far, too few to say.",
]), "under a hundred, only the number", few.lines);

const unread = await shown(null);
check(JSON.stringify(unread.lines) === JSON.stringify(["The times could not be read."]), "times that can't be read are said, and the page still opens", unread.lines);

await browser.close();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
