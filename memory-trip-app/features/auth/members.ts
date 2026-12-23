// Who belongs to a book. A person is a member of one book at most (unique index on userId).
import type { Db } from "@/lib/db-client";
import type { Session } from "./session";

export type CurrentUser = { id: string; displayName: string; coupleSpaceId: string };

const memberSelect = { coupleSpaceId: true, user: { select: { id: true, displayName: true } } } as const;
type MemberRow = { coupleSpaceId: string; user: { id: string; displayName: string } };
const toCurrentUser = ({ coupleSpaceId, user }: MemberRow): CurrentUser => ({ ...user, coupleSpaceId });

/** The person a session cookie belongs to, or null if they have signed out since it was made. */
export async function memberBySession(db: Db, { userId, version }: Session): Promise<CurrentUser | null> {
  const where = { userId, user: { sessionVersion: version } };
  const row = await db.coupleMember.findUnique({ where, select: memberSelect });
  return row && toCurrentUser(row);
}

/** `lineUserId` must come from something LINE has signed (a verified ID token or webhook call),
 *  never from the browser: whoever can choose it can choose who they are. */
export async function memberByLineId(db: Db, lineUserId: string): Promise<CurrentUser | null> {
  const row = await db.coupleMember.findFirst({ where: { user: { lineUserId } }, select: memberSelect });
  return row && toCurrentUser(row);
}
