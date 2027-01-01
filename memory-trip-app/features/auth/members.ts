// Who belongs to a book. A person is a member of one book at most (unique index on userId).
import type { Prisma } from "@/app/generated/prisma/client";
import type { Db } from "@/lib/db-client";
import type { Session } from "./session";
import type { Person } from "./types";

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

/** The one or two people of the book, the owner first. */
export async function peopleOf(db: Db | Prisma.TransactionClient, coupleSpaceId: string): Promise<Person[]> {
  const rows = await db.coupleMember.findMany({ where: { coupleSpaceId }, orderBy: { role: "asc" }, select: memberSelect });
  return rows.map(({ user }) => ({ id: user.id, name: user.displayName }));
}

/** Are all of them in this book? Null stands for both people, so there is nobody to look for. */
export async function areInBook(
  tx: Prisma.TransactionClient,
  coupleSpaceId: string,
  userIds: (string | null | undefined)[],
): Promise<boolean> {
  const named = [...new Set(userIds.filter((id) => id != null))];
  if (named.length === 0) return true;
  return (await tx.coupleMember.count({ where: { coupleSpaceId, userId: { in: named } } })) === named.length;
}
