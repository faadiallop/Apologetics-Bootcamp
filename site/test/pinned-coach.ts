import { vi } from "vitest";

vi.mock("../coach.json", () => {
  const sonnet = { model: "claude-sonnet-5-5", effort: "low", thinking: true, helps: false };
  return { default: { training: { ...sonnet }, practice: { ...sonnet } } };
});
