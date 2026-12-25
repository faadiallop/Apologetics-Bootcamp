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

/** One made ready too soon, when she goes on with the talk, is paid for and not used, so a practice makes few. */
export const PREPARED_AT_MOST = 2;
/** Cloudflare ends what the Worker goes on with 30 seconds after its reply, so nothing more comes of it then. */
export const LONGEST_MS = 30_000;
const LOOK_EVERY_MS = 200;

/** Whether the talk has come to its last turns by their number, as a sitting's plan counts them. The owner's own practices
 *  have no sitting, so the lines are counted here. */
const lastTurns = (session: Session) =>
  plan({ turns: session.lines.filter((l) => l.speaker === "trainee").length - 1, costMicros: 0, listenMs: 0, inProgress: true }, CAPS.practice).windDown;

/** Marks the session when the member has just taken his leave, so that its coaching is made ready next. Half of the
 *  practices of the release runs of Dec 25, 2026 ended with no leave that takesLeave sees: she thanked him first, or he
 *  left in other words. So it is also marked, once, when the talk is near its end (windingDown: the sitting's plan has told
 *  the coach so); the one mark left is kept for his leave. */
export function markLeave(session: Session, now: number, windingDown = false): boolean {
  const made = session.preparations ?? 0;
  if (session.mode !== "practice" || session.roundStart === null || made >= PREPARED_AT_MOST) return false;
  const lines = conversationLines(messagesFor(session));
  const nearing = made === 0 && (windingDown || lastTurns(session)) && String(lines.at(-1)).startsWith("Member:");
  if (!nearing && !takesLeave(lines)) return false;
  session.preparing = now;
  session.preparations = made + 1;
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
