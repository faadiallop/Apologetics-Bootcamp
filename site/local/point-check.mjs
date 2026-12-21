// The point check of a practice round run through the local bridge (src/point-check.ts builds the request;
// the bridge puts the point in and sends it, since the coach's tools run inside Claude Code there).

export const POINT_SLOT = "{{the member's point}}";
export const CHECK_KEY = process.env.POINT_CHECK_API_KEY || process.env.SITE_TEST_ANTHROPIC_API_KEY || "";

export async function checkPoint(request, point, key = CHECK_KEY, call = fetch) {
  if (!request || !key || !point) return null;
  const body = JSON.parse(JSON.stringify(request));
  for (const m of body.messages) if (typeof m.content === "string") m.content = m.content.replace(POINT_SLOT, point);
  try {
    const res = await call("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    const word = (data.content ?? []).filter((b) => b.type === "text").map((b) => b.text).join(" ").trim().toLowerCase().match(/[a-z]+/)?.[0];
    return word === "yes" ? true : word === "no" ? false : null;
  } catch {
    return null;
  }
}

