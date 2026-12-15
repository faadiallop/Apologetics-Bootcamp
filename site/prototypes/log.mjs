// The rounds of session 44b32931 (Dec 14–15, Islam), as the coach recorded each one's pass or fail.
export const ROUNDS = [
  ...["fail", "pass", "fail", "pass", "pass"].map((r, i) => ({ drill: "questions_that_make_the_point", n: i + 1, result: r })),
  ...["fail", "pass", "pass", "pass", "pass", "fail", "pass", "fail"].map((r, i) => ({ drill: "finding_the_flaws", n: i + 1, result: r })),
  // A round he leaves part-way (as at turn 105 of the Dec 15 session): counted neither way.
  { drill: "finding_the_flaws", n: 9, result: "left" },
];
