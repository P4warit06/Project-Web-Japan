// What the database knows about events from LINE. Ids only: no text, no user id.
import type { CurrentUser } from "@/features/auth/members";
import type { Db } from "@/lib/db-client";
import type { LineEvent } from "./schema";

const WEEK_MS = 7 * 24 * 60 * 60_000;

/** Takes an event, so that nobody else does. False = already taken: LINE can deliver an event twice.
 *  The row of an "unsend" event is also the marker that isUnsent() looks for. */
export async function claimEvent(db: Db, event: LineEvent): Promise<boolean> {
  const unsentMessageId = event.type === "unsend" ? event.unsend.messageId : null;
  const { count } = await db.lineWebhookEvent.createMany({
    data: { id: event.webhookEventId, unsentMessageId },
    skipDuplicates: true,
  });
  return count === 1;
}

/** Has the person taken this message back in LINE? */
export async function isUnsent(db: Db, lineMessageId: string): Promise<boolean> {
  const marker = await db.lineWebhookEvent.findFirst({ where: { unsentMessageId: lineMessageId }, select: { id: true } });
  return marker !== null;
}

/** Deletes a message from LINE and its answer, in this person's own chat only. */
export async function deleteExchangeFor(db: Db, person: CurrentUser, lineMessageId: string): Promise<void> {
  const { coupleSpaceId, id: userId } = person;
  await db.chatMessage.deleteMany({ where: { lineMessageId, session: { coupleSpaceId, userId } } });
}

/** A week is far longer than an event can be answered, even if LINE delivers it late (20 minutes). */
export async function forgetOldEvents(db: Db): Promise<void> {
  await db.lineWebhookEvent.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - WEEK_MS) } } });
}
