import { takesLeave } from "./ending-parts.mjs";
import type { Prepared, Ready } from "./ending-parts.mjs";
import { messagesFor } from "./engine";
import type { Session } from "./engine";
import { conversationLines } from "./point-check";

// The coaching of a practice, made ready while the trainee hears the member take his leave and answers him. All it rests
// on is said by then: choosing the moment and checking the answer took from 9 to 26 seconds after her goodbye
// (rounds/ending-waits.json), and none of it needs the goodbye. It is kept in the session's saved state, under the time it was begun, so that the turn that
// follows, which may run in another copy of the Worker, finds it there, and each turn's save clears it away.

/** One made ready too soon, when she goes on with the talk, is paid for and not used, so a practice makes few. */
export const PREPARED_AT_MOST = 2;
/** Cloudflare ends what the Worker goes on with 30 seconds after its reply. */
export const LONGEST_MS = 25_000;
const LOOK_EVERY_MS = 200;

/** Marks the session when the member has just taken his leave, so that its coaching is made ready next. */
export function markLeave(session: Session, now: number): boolean {
  const made = session.preparations ?? 0;
  if (session.mode !== "practice" || session.roundStart === null || made >= PREPARED_AT_MOST || !takesLeave(conversationLines(messagesFor(session)))) return false;
  session.preparing = now;
  session.preparations = made + 1;
  return true;
}

/** Keeps the coaching made ("" for none) in the saved session, unless a later turn has saved it since. */
export const keepPrepared = (db: D1Database, id: string, begun: number, prepared: Prepared | null): D1PreparedStatement =>
  db.prepare("UPDATE sessions SET state = json_set(state, '$.prepared', ?1) WHERE id = ?2 AND json_extract(state, '$.preparing') = ?3")
    .bind(prepared ? JSON.stringify(prepared) : "", id, begun);

/** Takes the mark off the session, and gives the way to ask for the coaching made since: null when it came to nothing,
 *  or not in time. undefined when none was begun. */
export function takePrepared(db: D1Database, id: string, session: Session, now: number, wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))): (() => Promise<Ready | null>) | undefined {
  const { preparing: begun, prepared: saved } = session;
  delete session.preparing;
  delete session.prepared;
  if (begun === undefined) return undefined;
  let left = LONGEST_MS - (now - begun);
  let kept: Prepared | null | undefined = saved === undefined ? undefined : saved && JSON.parse(saved);
  // His goodbye is said by the time this is asked, so a look that fails leaves the coaching to be made then, as ever.
  const look = async (enough: () => boolean) => {
    try {
      for (; !enough() && left > 0; left -= LOOK_EVERY_MS) {
        const row = await db.prepare("SELECT json_extract(state, '$.prepared') AS prepared FROM sessions WHERE id = ? AND json_extract(state, '$.preparing') = ?")
          .bind(id, begun).first<{ prepared: string | null }>();
        if (!row) return;
        if (row.prepared !== null) kept = row.prepared ? (JSON.parse(row.prepared) as Prepared) : null;
        if (!enough()) await wait(LOOK_EVERY_MS);
      }
    } catch (error) {
      console.error(`The coaching made ready could not be read (${String(error).slice(0, 300)}).`);
    }
  };
  return async () => {
    await look(() => kept !== undefined);
    if (!kept) return null;
    const found = kept.found ? Promise.resolve(kept.found) : look(() => !kept || kept.found !== null).then(() => kept?.found ?? []);
    return { ...kept, found };
  };
}
