import { createHash } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Duplex } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { PAUSE_MS, speechSpans, streamed, whisper } from "../scripts/time-hearing.mjs";

const SAMPLES_PER_MS = 16;
const FRAME_MS = 80;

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
  const longGap = Math.ceil(PAUSE_MS / FRAME_MS) * FRAME_MS;
  const shortGap = longGap - FRAME_MS;

  it("start and end where the speech does, to the frame", () => {
    expect(speechSpans(clip([["quiet", 400], ["speech", 800], ["quiet", 1040]]))).toEqual([[400, 1200]]);
  });

  it("make one span of two bursts with the longest frame-aligned gap shorter than PAUSE_MS", () => {
    const pcm = clip([["quiet", 400], ["speech", 800], ["quiet", shortGap], ["speech", 400], ["quiet", 1040]]);
    expect(speechSpans(pcm)).toEqual([[400, 1200 + shortGap + 400]]);
  });

  it("make two spans of two bursts with the shortest frame-aligned gap of PAUSE_MS or longer", () => {
    const pcm = clip([["quiet", 400], ["speech", 800], ["quiet", longGap], ["speech", 400], ["quiet", 1040]]);
    expect(speechSpans(pcm)).toEqual([[400, 1200], [1200 + longGap, 1200 + longGap + 400]]);
  });
});

const LISTENING_LEAD_MS = 300;
const REPLY_DELAY_MS = 250;
const TIMER_SLACK_MS = 2;
const SPEECH_ENDS_MS = 1200;
const oneAnswer = () => clip([["quiet", 400], ["speech", SPEECH_ENDS_MS - 400], ["quiet", 1040]]);

function textFrame(text: string) {
  const payload = Buffer.from(text);
  return Buffer.concat([Buffer.from([0x81, payload.length]), payload]);
}

function readFrames(socket: Duplex, onFrame: (opcode: number, payload: Buffer) => void) {
  let pending = Buffer.alloc(0);
  socket.on("data", (chunk: Buffer) => {
    pending = Buffer.concat([pending, chunk]);
    for (;;) {
      if (pending.length < 2) return;
      let length = pending[1] & 0x7f, at = 2;
      if (length === 126) { if (pending.length < 4) return; length = pending.readUInt16BE(2); at = 4; }
      else if (length === 127) { if (pending.length < 10) return; length = Number(pending.readBigUInt64BE(2)); at = 10; }
      if (pending.length < at + 4 + length) return;
      const mask = pending.subarray(at, at + 4);
      const payload = Buffer.from(pending.subarray(at + 4, at + 4 + length));
      for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
      onFrame(pending[0] & 0x0f, payload);
      pending = pending.subarray(at + 4 + length);
    }
  });
}

const servers: { close(): void }[] = [];
afterEach(() => { for (const s of servers.splice(0)) s.close(); });

async function listen(server: ReturnType<typeof createServer>) {
  servers.push({ close: () => { server.closeAllConnections(); server.close(); } });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, token: "stub" };
}

describe("C2: the wait the timing script reports", () => {
  it("for Whisper, is the time from the end of the speech to the reply", async () => {
    let askedAt = 0, repliedAt = 0;
    const server = createServer((req, res) => {
      askedAt = performance.now();
      req.resume();
      req.on("end", () => setTimeout(() => {
        res.setHeader("content-type", "application/json");
        repliedAt = performance.now();
        res.end(JSON.stringify({ text: "I have finished.", complete: true }));
      }, REPLY_DELAY_MS));
    });
    const stub = await listen(server);

    const startedAt = performance.now();
    const result = await whisper(oneAnswer(), stub);

    expect(repliedAt).toBeGreaterThan(0);
    expect(askedAt).toBeGreaterThanOrEqual(startedAt + SPEECH_ENDS_MS + PAUSE_MS - TIMER_SLACK_MS);
    expect(Math.abs((result.waitMs ?? NaN) - (repliedAt - (startedAt + SPEECH_ENDS_MS)))).toBeLessThan(30);
    expect(result.cut).toBe(false);
  });

  it("for Streamed, is the time from the end of the speech to the reply, the coach listening 300 ms before", async () => {
    let listeningAt = 0, repliedAt = 0;
    const server = createServer();
    server.on("upgrade", (req, socket: Duplex) => {
      const accept = createHash("sha1").update(req.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
      socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
      readFrames(socket, (opcode) => {
        if (opcode === 1 && !listeningAt) {
          listeningAt = performance.now();
          setTimeout(() => {
            repliedAt = performance.now();
            socket.write(textFrame(JSON.stringify({ type: "heard", text: "I have finished." })));
          }, LISTENING_LEAD_MS + SPEECH_ENDS_MS + REPLY_DELAY_MS);
        }
        if (opcode === 8) socket.end(Buffer.from([0x88, 0]));
      });
    });
    const stub = await listen(server);

    const result = await streamed(oneAnswer(), stub);

    expect(repliedAt).toBeGreaterThan(0);
    expect(Math.abs((result.waitMs ?? NaN) - (repliedAt - (listeningAt + LISTENING_LEAD_MS + SPEECH_ENDS_MS)))).toBeLessThan(30);
    expect(result.cut).toBe(false);
  });
});
