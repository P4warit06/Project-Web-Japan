// Who belongs to a book. A person is a member of one book at most (unique index on userId).
import type { Db } from "@/lib/db-client";

export type CurrentUser = { id: string; displayName: string; coupleSpaceId: string };

const memberSelect = { coupleSpaceId: true, user: { select: { id: true, displayName: true } } } as const;
type MemberRow = { coupleSpaceId: string; user: { id: string; displayName: string } };
const toCurrentUser = ({ coupleSpaceId, user }: MemberRow): CurrentUser => ({ ...user, coupleSpaceId });

export async function memberByUserId(db: Db, userId: string): Promise<CurrentUser | null> {
  const row = await db.coupleMember.findUnique({ where: { userId }, select: memberSelect });
  return row && toCurrentUser(row);
}

/** `lineUserId` must come from something LINE has signed (a verified ID token or webhook call),
 *  never from the browser: whoever can choose it can choose who they are. */
export async function memberByLineId(db: Db, lineUserId: string): Promise<CurrentUser | null> {
  const row = await db.coupleMember.findFirst({ where: { user: { lineUserId } }, select: memberSelect });
  return row && toCurrentUser(row);
}
