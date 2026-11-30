// The microphone and the voice a site round stands in for (run.mjs).
//
// The page listens through SpeechRecognition and speaks through speechSynthesis. These stand-ins
// hand it the trainee's words and record what it says, and otherwise behave as a browser does:
// the browser reports that he has started speaking, and gives his words once he has said them.
// He speaks at WORDS_PER_SECOND, so a page that cuts him off a few seconds into a long answer
// has the time to, and stop() then gives what he had said by that moment, as a browser does.
//
// The page calls window.__roundNextLine() for his next words (null when he has finished) and
// window.__roundSpoke(text) with each piece it says; run.mjs supplies both.

// About 150 words a minute, a common pace for speech.
export const WORDS_PER_SECOND = 2.5;

export function fakeSpeech(wordsPerSecond = WORDS_PER_SECOND) { return `
(() => {
  const WPS = ${Number(wordsPerSecond)};
  // He speaks only after the page has spoken. A listen that starts straight after his own words is
  // the page waiting for the rest of them; he has finished, so it hears nothing and is let go.
  let heardSince = false;
  class FakeRecognition {
    start() {
      this.live = true;
      this.speaking = null;
      if (!heardSince) return;
      window.__roundNextLine().then((line) => {
        if (!this.live) return;
        if (line === null) return;                       // he has finished: the test presses End
        heardSince = false;
        const words = line.split(/\\s+/).filter(Boolean);
        this.speaking = { words, from: performance.now() };
        this.onspeechstart && this.onspeechstart();
        this.timer = setTimeout(() => this.finish(words.length), (words.length / WPS) * 1000);
      });
    }
    // The listen ends with the first n words of his line heard, and the rest of it never said.
    finish(n) {
      if (!this.live) return;
      this.live = false;
      clearTimeout(this.timer);
      const said = this.speaking ? this.speaking.words.slice(0, n).join(" ") : "";
      this.speaking = null;
      if (said) this.onresult && this.onresult({ results: [[{ transcript: said }]] });
      this.onend && this.onend();
    }
    // As in a browser, stop() keeps what he has said so far, and abort() drops it. With nothing
    // said, both end the listen as aborted, a moment later.
    stop() {
      if (!this.live) return;
      if (!this.speaking) return this.abort();
      const n = Math.max(1, Math.floor(((performance.now() - this.speaking.from) / 1000) * WPS));
      setTimeout(() => this.finish(n), 0);
    }
    abort() {
      if (!this.live) return;
      this.live = false;
      clearTimeout(this.timer);
      this.speaking = null;
      setTimeout(() => { this.onerror && this.onerror({ error: "aborted" }); this.onend && this.onend(); }, 0);
    }
  }
  window.SpeechRecognition = FakeRecognition;
  window.webkitSpeechRecognition = FakeRecognition;
  if (!window.SpeechSynthesisUtterance) window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  const synth = {
    speak(u) { if ((u.text || "").trim()) heardSince = true; setTimeout(() => { u.onstart && u.onstart(); window.__roundSpoke(u.text || ""); u.onend && u.onend(); }, 0); },
    cancel() {}, pause() {}, resume() {},
    getVoices() { return []; },
    speaking: false, pending: false,
  };
  Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
})();
`; }
