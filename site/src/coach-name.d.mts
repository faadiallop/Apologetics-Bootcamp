export interface Coach {
  model: string;
  effort: "low" | "medium" | "high";
  thinking: boolean;
  helps: boolean;
}
export function checkCoach(coach: unknown): Coach;
export function coachNamed(name: string): Coach;
export function coachSaid(coach: Coach): string;
export function isHaiku(coach: Coach): boolean;
