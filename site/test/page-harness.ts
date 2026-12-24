import { readFileSync } from "node:fs";
import { Window } from "happy-dom";

export type SiteRequest = { method: string; path: string; body: unknown };
export type Site = (request: SiteRequest) => Response | Promise<Response>;

export type OpenedPage = {
  window: Window;
  document: Window["document"];
  requests: SiteRequest[];
  spoken: string[];
  click(selector: string): void;
  settle(): Promise<void>;
  close(): Promise<void>;
};

const html = readFileSync("public/index.html", "utf8");

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

export const held = () => {
  let answer!: (response: Response) => void;
  const response = new Promise<Response>((resolve) => (answer = resolve));
  return { response, answer };
};

export async function openPage(site: Site, opts: { hash?: string; stored?: Record<string, string>; width?: number; prepare?: (window: Window) => void } = {}): Promise<OpenedPage> {
  const window = new Window({
    url: "https://bootcamp.test/" + (opts.hash ?? ""),
    width: opts.width ?? 390,
    height: 844,
    settings: {
      enableJavaScriptEvaluation: true,
      suppressInsecureJavaScriptEnvironmentWarning: true,
      disableJavaScriptFileLoading: true,
      handleDisabledFileLoadingAsSuccess: true,
    },
  });
  for (const [key, value] of Object.entries(opts.stored ?? {})) window.localStorage.setItem(key, value);

  const requests: SiteRequest[] = [];
  const spoken: string[] = [];
  const page = window as unknown as Record<string, unknown>;
  const parsed = (body: unknown) => {
    if (typeof body !== "string") return body;
    try { return JSON.parse(body); } catch { return body; }
  };
  page.fetch = async (url: string, init: { method?: string; body?: unknown } = {}) => {
    const request = { method: init.method ?? "GET", path: String(url), body: parsed(init.body) };
    requests.push(request);
    return site(request);
  };
  page.speechSynthesis = { getVoices: () => [], speak: (u: { text: string }) => spoken.push(u.text), cancel: () => {} };
  page.SpeechSynthesisUtterance = class { constructor(public text: string) {} };
  page.vad = { MicVAD: { new: async () => ({ start() {}, pause() {}, destroy() {} }) } };
  page.AudioWorkletNode = class {};
  page.requestAnimationFrame = () => 0;
  Object.defineProperty(window.navigator, "mediaDevices", { value: { getUserMedia: async () => { throw new Error("no microphone"); } } });

  opts.prepare?.(window);
  window.document.write(html);
  const opened: OpenedPage = {
    window,
    document: window.document,
    requests,
    spoken,
    click(selector) {
      const el = window.document.querySelector(selector);
      if (!el) throw new Error(`nothing on the page matches ${selector}`);
      (el as unknown as { click(): void }).click();
    },
    async settle() {
      for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
    },
    // A turn still being sent is let finish first: the page would otherwise go on in a closed window.
    close: async () => { await opened.settle(); await window.happyDOM.close(); },
  };
  await opened.settle();
  return opened;
}
