import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const EVERY_TURN = resolve(dirname(fileURLToPath(import.meta.url)), "../../measure/every-turn");

export function everyTurnStatements(dir = EVERY_TURN) {
  return readdirSync(dir).filter((f) => f.endsWith(".md")).sort()
    .map((f) => readFileSync(join(dir, f), "utf8").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim());
}

export function parseRound(text) {
  const group = text.match(/\*\*Group:\*\*\s*`([^`]+)`/)?.[1] ?? "";
  const turns = Number(text.match(/\*\*Most trainee turns:\*\*\s*(\d+)/)?.[1] ?? 8);
  const section = (title) => text.split(/^## /m).find((s) => s.startsWith(title)) ?? "";
  const numbered = (part) => part.split("\n").filter((l) => /^\d+\.\s/.test(l)).map((l) => l.replace(/^\d+\.\s+/, "").trim());
  const quoted = (part) => part.split("\n").filter((l) => l.startsWith(">")).map((l) => l.replace(/^>\s?/, "")).join("\n").trim();
  const trainee = quoted(section("The simulated trainee"));
  const card = quoted(section("His card"));
  const cap = Number(text.match(/\*\*Cap:\*\*\s*\$?([\d.]+)/)?.[1] ?? NaN);
  const practice = /\*\*Reaches a practice conversation:\*\*\s*yes/i.test(text);
  const material = /\*\*Grader holds the group's material:\*\*\s*yes/i.test(text);
  const practiceTopic = text.match(/\*\*Practice topic:\*\*\s*`([^`]+)`/)?.[1] ?? "";
  // The trainee goes home and comes back the next day for this many turns; 0 where the file asks for no return.
  const comesBack = Number(text.match(/\*\*Comes back the next day for:\*\*\s*(\d+)/)?.[1] ?? 0);
  const statements = numbered(section("What the grader checks"));
  const questions = numbered(section("What the trainee is asked afterwards"));
  const name = trainee.match(/^You are ([A-Z][a-z]+)\b/)?.[1] ?? "";
  return {
    group, turns, comesBack, trainee, statements, questions, name, tester: statements.length === 0,
    card, cap: Number.isFinite(cap) ? cap : null, practice, practiceTopic, material,
  };
}

export function roundProblems(round) {
  const problems = [];
  if (!round.group) problems.push("a Group");
  if (!round.trainee) problems.push("a simulated trainee");
  if (!round.statements.length && !round.questions.length) {
    problems.push("the grader's statements, or the questions the trainee is asked afterwards");
  }
  return problems;
}
