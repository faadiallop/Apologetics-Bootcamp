import { vi } from "vitest";

// The setting every test runs with, whatever coach.json says, so that switching the coach there fails no check
// (blueprint #391). A test that needs another setting mocks the file itself; the paid replays unmock it.
vi.mock("../coach.json", () => {
  const sonnet = { model: "claude-sonnet-5-5", effort: "low", thinking: true, helps: false };
  return { default: { training: { ...sonnet }, practice: { ...sonnet } } };
});
