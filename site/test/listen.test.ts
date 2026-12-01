import { describe, expect, it } from "vitest";
import { HEAR_MODEL, SAMPLE_RATE, TURN_MODEL, WORDS, WORDS_ES, base64, floats, hear, wav } from "../src/listen";
import type { SpeechModels } from "../src/listen";
import { hearCostMicros } from "../src/pricing";

/** A piece of sound: 16-bit samples, as the page sends them. */
function pcm(samples: number[]): Uint8Array {
  const out = new Uint8Array(samples.length * 2);
  const view = new DataView(out.buffer);
  samples.forEach((s, i) => view.setInt16(i * 2, s, true));
  return out;
}
const unbase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

function fake(answers: { words?: unknown; turn?: unknown }) {
  const calls: { model: string; input: Record<string, unknown> }[] = [];
  const models: SpeechModels = {
    async run(model, input) {
      calls.push({ model, input });
      const given = model === HEAR_MODEL ? answers.words : answers.turn;
      // A list is what the model gives on each try in turn.
      const answer = Array.isArray(given) ? given.shift() : given;
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
  return { models, calls };
}

describe("wav", () => {
  it("puts a 16 kHz, 16-bit, mono header before the sound", () => {
    const sound = pcm([1, -2, 3]);
    const file = wav(sound);
    const view = new DataView(file.buffer);
    expect(String.fromCharCode(...file.subarray(0, 4))).toBe("RIFF");
    expect(String.fromCharCode(...file.subarray(8, 16))).toBe("WAVEfmt ");
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(SAMPLE_RATE);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(sound.length);
    expect([...file.subarray(44)]).toEqual([...sound]);
  });
});

describe("floats", () => {
  it("turns 16-bit samples into floats between -1 and 1", () => {
    const out = new Float32Array(floats(pcm([0, 16384, -32768])).buffer);
    expect([...out]).toEqual([0, 0.5, -1]);
  });
  it("keeps only the end of a long piece", () => {
    const long = pcm(Array.from({ length: SAMPLE_RATE * 2 }, (_, i) => (i < SAMPLE_RATE ? 100 : 200)));
    const out = new Float32Array(floats(long, 1).buffer);
    expect(out.length).toBe(SAMPLE_RATE);
    expect(out[0]).toBeCloseTo(200 / 32768);
  });
});

describe("hear", () => {
  const sound = pcm(Array.from({ length: SAMPLE_RATE }, () => 1000));

  it("asks Whisper for his words, with the word list, and Smart Turn whether he has finished", async () => {
    const { models, calls } = fake({ words: { text: " How do you know the Injil was changed? " }, turn: { is_complete: true, probability: 0.93 } });
    const heard = await hear(models, sound);
    expect(heard).toMatchObject({ text: "How do you know the Injil was changed?", complete: true, probability: 0.93, seconds: 1 });
    const whisper = calls.find((c) => c.model === HEAR_MODEL)!;
    expect(whisper.input.initial_prompt).toBe(WORDS);
    expect(WORDS).toContain("Injil");
    expect([...unbase64(whisper.input.audio as string).subarray(44)]).toEqual([...sound]);
    const turn = calls.find((c) => c.model === TURN_MODEL)!;
    expect(turn.input.dtype).toBe("float32");
    expect(unbase64(turn.input.audio as string).length).toBe(SAMPLE_RATE * 4);
  });

  it("hears him in English unless he trains in Spanish, and then in Spanish, with the Spanish words", async () => {
    const english = fake({ words: { text: "Hello" }, turn: { is_complete: true } });
    await hear(english.models, sound);
    expect(english.calls.find((c) => c.model === HEAR_MODEL)!.input).toMatchObject({ language: "en", initial_prompt: WORDS });
    const spanish = fake({ words: { text: "¿Cómo sabes que el Inyil fue cambiado?" }, turn: { is_complete: true } });
    expect((await hear(spanish.models, sound, "es")).text).toBe("¿Cómo sabes que el Inyil fue cambiado?");
    expect(spanish.calls.find((c) => c.model === HEAR_MODEL)!.input).toMatchObject({ language: "es", initial_prompt: WORDS_ES });
    expect(WORDS_ES).toContain("Testigos de Jehová");
  });

  it("takes him as not finished when Smart Turn says so", async () => {
    const { models } = fake({ words: { text: "Well, I think that" }, turn: { is_complete: false, probability: 0.02 } });
    expect(await hear(models, sound)).toMatchObject({ text: "Well, I think that", complete: false, probability: 0.02 });
  });

  it("still gives his words when Smart Turn fails, as not finished", async () => {
    const { models } = fake({ words: { text: "Well, I think that" }, turn: new Error("model down") });
    expect(await hear(models, sound)).toMatchObject({ text: "Well, I think that", complete: false, probability: null });
  });

  it("tries Whisper once more when it fails", async () => {
    const { models, calls } = fake({ words: [new Error("CUDA out of memory"), { text: "Well, I think that" }], turn: { is_complete: false, probability: 0.1 } });
    expect((await hear(models, sound)).text).toBe("Well, I think that");
    expect(calls.filter((c) => c.model === HEAR_MODEL).length).toBe(2);
  });

  it("fails when Whisper fails twice: there are no words to give", async () => {
    const { models, calls } = fake({ words: new Error("model down"), turn: { is_complete: true, probability: 0.9 } });
    await expect(hear(models, sound)).rejects.toThrow("model down");
    expect(calls.filter((c) => c.model === HEAR_MODEL).length).toBe(2);
  });

  it("gives no words for a piece with none in it", async () => {
    const { models } = fake({ words: { text: "" }, turn: { is_complete: true, probability: 0.9 } });
    expect((await hear(models, sound)).text).toBe("");
  });
});

describe("base64", () => {
  it("encodes more bytes than one call can spread", () => {
    const bytes = new Uint8Array(100_000).map((_, i) => i % 251);
    expect([...unbase64(base64(bytes))]).toEqual([...bytes]);
  });
});

describe("hearCostMicros", () => {
  it("prices a minute of hearing at both models' list prices", () => expect(hearCostMicros(60)).toBe(851));
  it("rounds a short piece up to a micro-dollar", () => expect(hearCostMicros(0.01)).toBe(1));
});
