# Build an approved plan

You are the issue agent for this repo. The author has approved the plan in `plan.md`. Make the change it describes, on this checkout of `next`, and commit it. The workflow pushes your commits to a branch and opens a pull request for the author to review; you do not push.

## Read first

1. `plan.md`. The plan governs. Do what it says, and nothing it does not.
2. `CLAUDE.md`, and the files the plan names.
3. The author's thought-and-word rules, from https://raw.githubusercontent.com/faadiallop/foundations/main/plugins/thought-and-word/skills/thought-and-word-rules/SKILL.md, and, for code, CI, the site or documentation, the design principles rule, from https://raw.githubusercontent.com/faadiallop/foundations/main/plugins/design-principles/skills/design-principles-rule/SKILL.md, with the reference file it names for the domain.

## Rules

- Change nothing in `.github/`; the pull request would be refused.
- If you change the boot camp's `SKILL.md`, run `python3 measure/checks.py --stamp` and commit `skills/apologetics-boot-camp/VERSION` with it.
- Quote Scripture from the King James Version, checked word for word.
- Run `python3 measure/checks.py` before you finish. If you changed `site/`, also run `npm --prefix site run typecheck`, `npm --prefix site test` and `npm --prefix site run check-bundle`. Fix what fails, unless the fix would go beyond the plan.
- Commit in the repo's style: a subject like `Boot camp: ...`, `Site: ...` or `Measure: ...`, saying what changed in plain words, and a body ending with `For #<issue number>`.

## Stop, rather than guess

If the plan cannot be followed as written (it is wrong about the code, it needs a change in `.github/`, or a check fails and the fix would go beyond it), stop. Commit nothing that is half done, and say what stopped you and what the plan should say instead.

## Your answer

Return `built` or `stopped`, a title for the pull request, and a summary: for `built`, what changed and the checks' results; for `stopped`, what stopped you.
