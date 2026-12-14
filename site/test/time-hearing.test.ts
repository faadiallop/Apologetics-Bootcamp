import { describe, expect, it } from "vitest";
import { PAUSE_MS, spans } from "../scripts/time-hearing.mjs";

const SAMPLES_PER_MS = 16;
const FRAME_MS = 80;
const toFrame = (ms: number) => Math.round(ms / FRAME_MS) * FRAME_MS;

function clip(parts: ["quiet" | "speech", number][]) {
  const pcm = new Int16Array(parts.reduce((n, [, ms]) => n + ms, 0) * SAMPLES_PER_MS);
  let at = 0;
  for (const [kind, ms] of parts) {
    const end = at + ms * SAMPLES_PER_MS;
    if (kind === "speech") for (let i = at; i < end; i++) pcm[i] = i % 2 ? 8000 : -8000;
    at = end;
  }
  return pcm;
}

describe("C1: the spans of speech the timing script finds", () => {
  const shortGap = toFrame(PAUSE_MS / 2);
  const longGap = toFrame(PAUSE_MS + 2 * FRAME_MS);

  it("start and end where the speech does, to the frame", () => {
    expect(spans(clip([["quiet", 400], ["speech", 800], ["quiet", 1040]]))).toEqual([[400, 1200]]);
  });

  it("make one span of two bursts with a gap shorter than PAUSE_MS", () => {
    const pcm = clip([["quiet", 400], ["speech", 800], ["quiet", shortGap], ["speech", 400], ["quiet", 1040]]);
    expect(spans(pcm)).toEqual([[400, 1200 + shortGap + 400]]);
  });

  it("make two spans of two bursts with a gap of PAUSE_MS or longer", () => {
    const pcm = clip([["quiet", 400], ["speech", 800], ["quiet", longGap], ["speech", 400], ["quiet", 1040]]);
    expect(spans(pcm)).toEqual([[400, 1200], [1200 + longGap, 1200 + longGap + 400]]);
  });
});
