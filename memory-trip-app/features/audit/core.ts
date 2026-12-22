// The audit log answers "who did that, and when?" (who deleted the trip, when did someone sign in).
//  - Ids only: never a title, a message, a file name, a person's name or an IP address.
//  - Clearing the chat and changing what the chatbot may know are NOT logged. They are private to
//    one person, and a line like "chat cleared, 22:31" can put someone at risk whose partner
//    checks up on them.
//  - No page shows the log, for the same reason. It is read in the database.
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
  | "data.export"
  | "book.delete-request"
  | "book.delete-cancel";

export type AuditEntry = {
  coupleSpaceId: string;
  /** Null when the person is already gone (they just deleted their account). */
  userId: string | null;
  action: AuditAction;
  /** What it was done to, e.g. { type: "trip", id: "…" }. */
  resource?: { type: "trip" | "place" | "memory" | "photo"; id: string };
};

/** Writes one line. Pass the transaction of the change itself, so that neither exists alone. */
export async function recordAudit(db: Pick<Db, "auditLog">, entry: AuditEntry): Promise<void> {
  const { coupleSpaceId, userId, action, resource } = entry;
  await db.auditLog.create({
    data: { coupleSpaceId, userId, action, resourceType: resource?.type, resourceId: resource?.id },
  });
}
