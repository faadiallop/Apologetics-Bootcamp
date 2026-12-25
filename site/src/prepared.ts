import { takesLeave } from "./ending-parts.mjs";
import type { Prepared, Ready } from "./ending-parts.mjs";
import { messagesFor } from "./engine";
import type { Session } from "./engine";
import { conversationLines } from "./point-check";
import { CAPS, plan } from "./sittings";

// The coaching of a practice, made ready while the trainee hears the member take his leave and answers him. All it rests
// on is said by then: choosing the moment and checking the answer took from 8 to 26 seconds after her goodbye
// (rounds/ending-waits.json), and none of it needs the goodbye. It is kept in the session's saved state, under the time it
// was begun, so that the turn that follows, which may run in another copy of the Worker, finds it there, and each turn's
// save clears it away. The turn that follows never rests on it: what is not there by her goodbye is raced by the coach
// asked as ever (coachWith, src/anthropic.ts), so one that is slow, or cut off, holds up nothing.

/** One made ready too soon, when she goes on with the talk, is paid for and not used, so a practice makes few: this many
 *  at his leave, and one near the end of the talk. */
export const PREPARED_AT_MOST = 2;
/** Cloudflare ends what the Worker goes on with 30 seconds after its reply, so nothing more comes of it then. */
export const LONGEST_MS = 30_000;
const LOOK_EVERY_MS = 200;

/** Whether the talk has come to its last turns by its own lines, as a sitting's plan counts them: the owner's practices have
 *  no sitting to tell it. */
const lastTurns = (session: Session) =>
  plan({ turns: session.lines.filter((l) => l.speaker === "trainee").length - 1, costMicros: 0, listenMs: 0, inProgress: true }, CAPS.practice).windDown;

/** Marks the session when the member has just taken his leave, so that its coaching is made ready next. Of the 21 practices
 *  of the release runs of Dec 25, 2026, 11 ended with no leave that takesLeave saw. So the session is marked once more, when
 *  the talk is near its end (windingDown: its sitting's plan says so). That mark is counted apart, so that no leave goes
 *  without its own for it. */
export function markLeave(session: Session, now: number, windingDown = false): boolean {
  if (session.mode !== "practice" || session.roundStart === null) return false;
  const lines = conversationLines(messagesFor(session)), made = session.preparations ?? 0;
  if (made < PREPARED_AT_MOST && takesLeave(lines)) session.preparations = made + 1;
  else if (!session.preparedNearEnd && (windingDown || lastTurns(session)) && String(lines.at(-1)).startsWith("Member:")) session.preparedNearEnd = true;
  else return false;
  session.preparing = now;
  return true;
}

/** Keeps the coaching made ("" for none) in the saved session, unless a later turn has saved it since. */
export const keepPrepared = (db: D1Database, id: string, begun: number, prepared: Prepared | null): D1PreparedStatement =>
  db.prepare("UPDATE sessions SET state = json_set(state, '$.prepared', ?1) WHERE id = ?2 AND json_extract(state, '$.preparing') = ?3")
    .bind(prepared ? JSON.stringify(prepared) : "", id, begun);

/** Takes the mark off the session, and gives the way to ask for the coaching made since: null when it came to nothing,
 *  or its time is over with less than enough of it made. undefined when none was begun. */
export function takePrepared(db: D1Database, id: string, session: Session, clock = Date.now, wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))): Ready | undefined {
  const { preparing: begun, prepared: saved } = session;
  delete session.preparing;
  delete session.prepared;
  if (begun === undefined) return undefined;
  const read = (state: string) => (state ? (JSON.parse(state) as Prepared) : null);
  let kept: Prepared | null | undefined = saved === undefined ? undefined : read(saved);
  return async (enough) => {
    try {
      while (kept !== null && !(kept && enough(kept))) {
        const row = await db.prepare("SELECT json_extract(state, '$.prepared') AS prepared FROM sessions WHERE id = ? AND json_extract(state, '$.preparing') = ?")
          .bind(id, begun).first<{ prepared: string | null }>();
        if (row && row.prepared !== null) kept = read(row.prepared);
        if (!row || kept === null || enough(kept) || clock() - begun >= LONGEST_MS) break;
        await wait(LOOK_EVERY_MS);
      }
    } catch (error) {
      console.error(`The coaching made ready could not be read (${String(error).slice(0, 300)}).`);
    }
    return kept ?? null;
  };
}
