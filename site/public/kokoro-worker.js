// The Kokoro voice, on trial (see "The voice" in the README). Kokoro is an open speech model that
// runs in the browser itself, so it costs nothing to use. It runs here, off the page's own thread,
// so that the bars keep moving while a sentence is being made.
//
// The page sends {load: {device, dtype}} once, then {id, text} for each piece to be spoken, and
// {dropBelow: id} when the coach is cut short: pieces asked for before that id are not made.
// This sends back {ready: true} or {ready: false, error}, then {id, audio, rate, ms} or {id, error}.
//
// The library and the model come from outside the site, each at a fixed version: the library from
// jsDelivr, the model (about 92 MB for "q8") from Hugging Face. The browser keeps both afterwards.
import { KokoroTTS } from "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js";

const MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";
// Kokoro's own top-graded voices are women's; this is one of the best graded of its men's.
const VOICE = "am_michael";

let tts = null;
// One piece is made at a time, in the order asked for.
let line = Promise.resolve();
let dropBelow = 0;

onmessage = ({ data }) => {
  if (data.load) {
    line = line.then(async () => {
      try {
        tts = await KokoroTTS.from_pretrained(MODEL, data.load);
        postMessage({ ready: true });
      } catch (error) {
        postMessage({ ready: false, error: String(error && error.message || error).slice(0, 300) });
      }
    });
    return;
  }
  if (data.dropBelow) { dropBelow = data.dropBelow; return; }
  line = line.then(async () => {
    try {
      if (data.id < dropBelow) throw new Error("dropped");
      const began = performance.now();
      const made = await tts.generate(data.text, { voice: VOICE });
      const audio = made.audio;
      postMessage({ id: data.id, audio, rate: made.sampling_rate, ms: Math.round(performance.now() - began) }, [audio.buffer]);
    } catch (error) {
      postMessage({ id: data.id, error: String(error && error.message || error).slice(0, 300) });
    }
  });
};
