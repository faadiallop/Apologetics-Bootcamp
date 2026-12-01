// Hearing. The page sends each piece of the trainee's answer here as sound, once he pauses, and two
// models on Workers AI hear it at the same time: Whisper writes down his words, and Smart Turn judges
// from his voice whether he has finished. The page gathers the pieces and sends them as a turn.
//
// A piece is raw 16-bit little-endian PCM at 16 kHz, mono: what the page's voice detector hands over.
// The models are passed in, so this file can be tested without them.

import type { Language } from "./materials";

export const HEAR_MODEL = "@cf/openai/whisper-large-v3-turbo";
export const TURN_MODEL = "@cf/pipecat-ai/smart-turn-v2";
export const SAMPLE_RATE = 16_000;
const BYTES_PER_SECOND = SAMPLE_RATE * 2;
/** The shortest piece worth hearing, and the longest one piece may be. */
export const SHORTEST_BYTES = BYTES_PER_SECOND / 5;
export const LONGEST_BYTES = BYTES_PER_SECOND * 120;
/** Smart Turn judges from how a turn ends, so it is given only the end of a long piece. */
const TURN_SECONDS = 8;

/**
 * Words Whisper is told to expect, so that it spells them rightly: without them it heard "Injil" as
 * "Anjil". A list biases its hearing; it does not force a word. Keep it short, and to words a
 * trainee says aloud that an English listener would not know how to spell.
 */
export const WORDS =
  "Injil, Tawrat, Zabur, Qur'an, surah, hadith, Tawhid, shirk, Isa, Allah, Muhammad, " +
  "Jehovah's Witnesses, Watchtower, New World Translation, Kingdom Hall, Michael the archangel, " +
  "Tanakh, Torah, Mashiach, Yeshua, Isaiah 53, Septuagint, " +
  "icon, veneration, Theotokos, Nicaea, iconoclast, " +
  "John 1:1, Colossians 1:16, Deuteronomy 18:18.";

/** The same words as a Spanish speaker says them, for a trainee who trains in Spanish. */
export const WORDS_ES =
  "Inyil, Torá, Zabur, Corán, sura, hadiz, Tawhid, shirk, Isa, Alá, Mahoma, " +
  "Testigos de Jehová, La Atalaya, Traducción del Nuevo Mundo, Salón del Reino, el arcángel Miguel, " +
  "Tanaj, Mashíaj, Yeshúa, Isaías 53, Septuaginta, " +
  "ícono, veneración, Theotokos, Nicea, iconoclasta, " +
  "Juan 1:1, Colosenses 1:16, Deuteronomio 18:18.";

/** What Whisper is told of each language: its code, and the words to expect in it. */
const HEARING: Record<Language, { language: string; words: string }> = {
  en: { language: "en", words: WORDS },
  es: { language: "es", words: WORDS_ES },
};

/** The part of Workers AI this file uses. */
export interface SpeechModels {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
}

export interface Heard {
  /** His words in this piece; empty when it held no speech. */
  text: string;
  /** Whether his voice says he has finished. False when Smart Turn could not be asked. */
  complete: boolean;
  /** Smart Turn's own confidence that he has finished, or null when it could not be asked. */
  probability: number | null;
  seconds: number;
  /** How long each model took, for the log: the wait is theirs. */
  hearMs: number;
  turnMs: number | null;
}

export function base64(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

/** The piece as a WAV file, which is how Whisper takes it. */
export function wav(pcm: Uint8Array): Uint8Array {
  const out = new Uint8Array(44 + pcm.length);
  const view = new DataView(out.buffer);
  const ascii = (at: number, text: string) => { for (let i = 0; i < text.length; i++) out[at + i] = text.charCodeAt(i); };
  ascii(0, "RIFF");
  view.setUint32(4, 36 + pcm.length, true);
  ascii(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);   // PCM
  view.setUint16(22, 1, true);   // mono
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, BYTES_PER_SECOND, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, pcm.length, true);
  out.set(pcm, 44);
  return out;
}

/** The end of the piece as 32-bit floats between -1 and 1, which is how Smart Turn takes it. */
export function floats(pcm: Uint8Array, seconds = TURN_SECONDS): Uint8Array {
  const from = Math.max(0, pcm.length - seconds * BYTES_PER_SECOND);
  const view = new DataView(pcm.buffer, pcm.byteOffset + from, pcm.length - from);
  const out = new Float32Array(view.byteLength / 2);
  for (let i = 0; i < out.length; i++) out[i] = view.getInt16(i * 2, true) / 32768;
  return new Uint8Array(out.buffer);
}

// Whisper's own silence filter (`vad_filter`) is left off: the page's voice detector has already cut
// the silence, and with the filter on a piece took about a second longer to hear (measured, Nov 2026).
/** Hear one piece. Whisper failing twice is an error; Smart Turn failing only means the page waits as it used to. */
export async function hear(models: SpeechModels, pcm: Uint8Array, language: Language = "en"): Promise<Heard> {
  const began = Date.now();
  const took = { hear: 0, turn: null as number | null };
  // Whisper is tried once more when it fails: on Workers AI it now and then fails for want of room
  // ("CUDA out of memory", seen in testing), and the next try goes through.
  const { language: code, words: expected } = HEARING[language];
  const whisper = () => models.run(HEAR_MODEL, { audio: base64(wav(pcm)), language: code, initial_prompt: expected });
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
