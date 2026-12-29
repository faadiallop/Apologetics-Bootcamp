import setting from "../coach.json";
import { checkCoach, coachNamed } from "./coach-name.mjs";
import type { Coach } from "./coach-name.mjs";
import type { Mode } from "./sittings";

export type { Coach };

/** The coach of a training or of a practice (blueprint #391): the one the setting in coach.json names, or, for one run
 *  on the owner's local copy, the one named. */
export const coachFor = (mode: Mode, named?: string): Coach => (named ? coachNamed(named) : checkCoach(setting[mode]));
