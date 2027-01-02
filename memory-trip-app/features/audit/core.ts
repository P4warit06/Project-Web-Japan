// The audit log answers "who did that, and when?" (who deleted the trip, when did someone sign in).
//  - Ids only: never a title, a message, a file name, a person's name or an IP address.
//  - Clearing the chat and changing what the chatbot may know are NOT logged. They are private to
//    one person, and a line like "chat cleared, 22:31" can put someone at risk whose partner
//    checks up on them.
//  - No page shows the log, for the same reason. The app itself only looks up what concerns both
//    people: that one of them wants to keep the book (features/privacy) or has left it.
//  - It is kept for one year.
import type { Db } from "@/lib/db-client";

export type AuditAction =
  | "auth.login"
  | "invite.create"
  | "member.join"
  | "member.leave"
  | "trip.delete"
  | "place.delete"
  | "memory.delete"
  | "photo.delete"
  | "bin.bring-back"
  | "bin.delete"
  | "data.export"
  | "book.delete-request"
  | "book.delete-cancel";

/** Who does something, and in which book. Always from the session, never from the request. */
export type Actor = { coupleSpaceId: string; userId: string };

export type Resource = { type: "trip" | "place" | "memory" | "photo"; id: string };

export type AuditEntry = {
  coupleSpaceId: string;
  /** Null when the person is already gone (they just deleted their account). */
  userId: string | null;
  action: AuditAction;
  /** What it was done to, e.g. { type: "trip", id: "…" }. Several things: one line for each. */
  resource?: Resource | Resource[];
};

const KEEP_MS = 365 * 24 * 60 * 60_000; // one year

/** Writes one line (or one for each resource). Pass the transaction of the change itself, so that neither exists alone. */
export async function recordAudit(db: Pick<Db, "auditLog">, entry: AuditEntry): Promise<void> {
  const { coupleSpaceId, userId, action, resource } = entry;
  await db.auditLog.createMany({
    data: [resource].flat().map((it) => ({ coupleSpaceId, userId, action, resourceType: it?.type, resourceId: it?.id })),
  });
  // Old lines leave when a new one arrives. The index on book and time makes this one quick look.
  await forgetOldEntries(db, coupleSpaceId);
}

/** Deletes the lines that are older than a year, of one book or (once a day) of all. */
export async function forgetOldEntries(db: Pick<Db, "auditLog">, coupleSpaceId?: string): Promise<void> {
  await db.auditLog.deleteMany({ where: { coupleSpaceId, createdAt: { lt: new Date(Date.now() - KEEP_MS) } } });
}
