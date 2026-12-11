const WAV_FORMAT_PCM = 1;
const CHANNELS_MONO = 1;
export const HEAR_MODEL = "@cf/openai/whisper-large-v3-turbo";
export const TURN_MODEL = "@cf/pipecat-ai/smart-turn-v2";
export const SAMPLE_RATE = 16_000;
const BYTES_PER_SECOND = SAMPLE_RATE * 2;
export const SHORTEST_BYTES = BYTES_PER_SECOND / 5;
export const LONGEST_BYTES = BYTES_PER_SECOND * 120;
const TURN_SECONDS = 8;

export const WORDS =
  "Injil, Tawrat, Zabur, Qur'an, surah, hadith, Tawhid, shirk, Isa, Allah, Muhammad, " +
  "Jehovah's Witnesses, Watchtower, New World Translation, Kingdom Hall, Michael the archangel, " +
  "Tanakh, Torah, Mashiach, Yeshua, Isaiah 53, Septuagint, " +
  "icon, veneration, Theotokos, Nicaea, iconoclast, " +
  "John 1:1, Colossians 1:16, Deuteronomy 18:18.";

export interface SpeechModels {
  run(model: string, input: Record<string, unknown>, options?: { websocket?: boolean }): Promise<unknown>;
}

export interface Heard {
  text: string;
  complete: boolean;
  probability: number | null;
  seconds: number;
  hearMs: number;
  turnMs: number | null;
}

export function base64(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

export function wav(pcm: Uint8Array): Uint8Array {
  const out = new Uint8Array(44 + pcm.length);
  const view = new DataView(out.buffer);
  const ascii = (at: number, text: string) => { for (let i = 0; i < text.length; i++) out[at + i] = text.charCodeAt(i); };
  ascii(0, "RIFF");
  view.setUint32(4, 36 + pcm.length, true);
  ascii(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, WAV_FORMAT_PCM, true);
  view.setUint16(22, CHANNELS_MONO, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, BYTES_PER_SECOND, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, pcm.length, true);
  out.set(pcm, 44);
  return out;
}

export function floats(pcm: Uint8Array, seconds = TURN_SECONDS): Uint8Array {
  const from = Math.max(0, pcm.length - seconds * BYTES_PER_SECOND);
  const view = new DataView(pcm.buffer, pcm.byteOffset + from, pcm.length - from);
  const out = new Float32Array(view.byteLength / 2);
  for (let i = 0; i < out.length; i++) out[i] = view.getInt16(i * 2, true) / 32768;
  return new Uint8Array(out.buffer);
}

export async function hear(models: SpeechModels, pcm: Uint8Array): Promise<Heard> {
  const began = Date.now();
  const took = { hear: 0, turn: null as number | null };
  // Whisper is tried once more when it fails: on Workers AI it now and then fails for want of room
  // ("CUDA out of memory", seen in testing), and the next try goes through.
  const whisper = () => models.run(HEAR_MODEL, { audio: base64(wav(pcm)), language: "en", initial_prompt: WORDS });
  const words = whisper()
    .catch(() => whisper())
    .then((out) => { took.hear = Date.now() - began; return out as { text?: string }; });
  const finished = models
    .run(TURN_MODEL, { audio: base64(floats(pcm)), dtype: "float32" })
    .then((out) => { took.turn = Date.now() - began; return out as { is_complete?: boolean; probability?: number }; })
    .catch(() => null);
  const [heard, turn] = await Promise.all([words, finished]);
  return {
    text: (heard.text ?? "").trim(),
    complete: turn?.is_complete === true,
    probability: typeof turn?.probability === "number" ? turn.probability : null,
    seconds: pcm.length / BYTES_PER_SECOND,
    hearMs: took.hear,
    turnMs: took.turn,
  };
}
