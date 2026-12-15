import { readFileSync } from "node:fs";
import { Window } from "happy-dom";
import { describe, expect, it } from "vitest";

// The owner's start script opens the local site at "#owner-token=<token>", so he is signed in without
// typing it. The page takes the token only at a local address, and clears it from the address at once.

const html = readFileSync("public/index.html", "utf8");

async function open(url: string, stored: Record<string, string> = {}) {
  const window = new Window({
    url,
    width: 390,
    height: 844,
    settings: { enableJavaScriptEvaluation: true, suppressInsecureJavaScriptEnvironmentWarning: true, disableJavaScriptFileLoading: true, handleDisabledFileLoadingAsSuccess: true },
  });
  for (const [key, value] of Object.entries(stored)) window.localStorage.setItem(key, value);
  const sent: string[] = [];
  const page = window as unknown as Record<string, unknown>;
  page.fetch = async (_url: string, init: { headers?: Record<string, string> } = {}) => {
    sent.push(init.headers?.authorization ?? "");
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  };
  page.speechSynthesis = { getVoices: () => [], speak: () => {}, cancel: () => {} };
  page.SpeechSynthesisUtterance = class {};
  page.vad = { MicVAD: { new: async () => ({ start() {}, pause() {}, destroy() {} }) } };
  page.AudioWorkletNode = class {};
  page.requestAnimationFrame = () => 0;
  Object.defineProperty(window.navigator, "mediaDevices", { value: { getUserMedia: async () => { throw new Error("no microphone"); } } });
  window.document.write(html);
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
  return { window, sent };
}

describe("the owner's token handed in the address", () => {
  it("signs him in at a local address and clears the token from the address", async () => {
    const { window, sent } = await open("http://127.0.0.1:8787/#owner-token=owner%20secret");
    expect(window.localStorage.getItem("invite-code")).toBe("owner secret");
    expect(window.location.hash).toBe("");
    expect(window.location.href).not.toContain("secret");
    expect(sent).toContain("Bearer owner secret");
    await window.happyDOM.close();
  });

  it("keeps his kept sessions when the token is the one he is already signed in with", async () => {
    const { window } = await open("http://localhost:8787/#owner-token=same", { "invite-code": "same", sessions: '{"islam":{"id":"s1","at":1}}' });
    expect(window.localStorage.getItem("sessions")).toContain("s1");
    await window.happyDOM.close();
  });

  it("is ignored on the live site, and still cleared from the address", async () => {
    const { window, sent } = await open("https://bootcamp-site.example/#owner-token=owner-secret");
    expect(window.localStorage.getItem("invite-code")).toBeNull();
    expect(window.location.href).not.toContain("secret");
    expect(sent.some((a) => a.includes("owner-secret"))).toBe(false);
    await window.happyDOM.close();
  });
});
