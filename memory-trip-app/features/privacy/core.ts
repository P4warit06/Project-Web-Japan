// Leaving the book and deleting it. What belongs to one person, that person deletes alone and at any
// time. What belongs to both, only both can delete together.
//
// Every function here that changes something locks the book first. Two decisions made at the same
// moment are then taken one after the other, and the second one sees what the first has changed.
import type { Prisma } from "@/app/generated/prisma/client";
import { recordAudit, type Actor } from "@/features/audit/core";
import { leaveBinFor } from "@/features/bin/core";
import { deleteAllWithFiles } from "@/features/media/files";
import { deleteLettersOf } from "@/features/letters/core";
import type { Db } from "@/lib/db-client";
import { holdBookAlone, PATIENT } from "@/lib/db-lock";
import type { BookState, PhotoTotals } from "./types";

type Tx = Prisma.TransactionClient;

const NO_REQUEST = { deletionRequestedById: null, deletionRequestedAt: null };

/** Who else is in the book, and whether someone has asked to delete it. */
export async function getBookStateFor(db: Db, { coupleSpaceId, userId }: Actor): Promise<BookState> {
  const book = await db.coupleSpace.findUniqueOrThrow({
    where: { id: coupleSpaceId },
    select: {
      deletionRequestedById: true,
      deletionRequestedAt: true,
      members: { where: { userId: { not: userId } }, select: { user: { select: { displayName: true } } } },
    },
  });
  const { deletionRequestedById: askedBy, deletionRequestedAt: askedAt } = book;
  return {
    partnerName: book.members[0]?.user.displayName ?? null,
    deletionRequest: askedBy && askedAt ? { mine: askedBy === userId, at: askedAt.toISOString() } : null,
  };
}

const DAY_MS = 24 * 60 * 60_000;

/** Has the partner, in the last 7 days, answered this person's request with "keep the book"? */
export async function wasDeclinedFor(db: Db, { coupleSpaceId, userId }: Actor): Promise<boolean> {
  const [last, before] = await db.auditLog.findMany({
    where: { coupleSpaceId, action: { in: ["book.delete-request", "book.delete-cancel"] } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 2,
    select: { action: true, userId: true, createdAt: true },
  });
  if (last?.action !== "book.delete-cancel" || before?.action !== "book.delete-request") return false;
  const byPartner = last.userId !== null && last.userId !== userId; // null: that person has left
  return byPartner && before.userId === userId && last.createdAt.getTime() > Date.now() - 7 * DAY_MS;
}

export async function getPhotoTotalsFor(db: Db, { coupleSpaceId, userId }: Actor): Promise<PhotoTotals> {
  const all = { where: { coupleSpaceId }, _count: true, _sum: { sizeBytes: true } } as const;
  const mine = { where: { coupleSpaceId, uploadedById: userId } };
  const [photos, tickets, ...added] = await Promise.all([
    db.mediaAsset.aggregate(all),
    db.ticket.aggregate(all),
    db.mediaAsset.count(mine),
    db.binPhoto.count(mine),
    db.ticket.count(mine),
    db.binTicket.count(mine),
  ]);
  return {
    count: photos._count,
    bytes: (photos._sum.sizeBytes ?? 0) + (tickets._sum.sizeBytes ?? 0),
    mine: added.reduce((sum, n) => sum + n, 0),
  };
}

/** Deletes the person and all that is theirs alone; the book stays with the partner. If nobody else
 *  is there, the whole book goes. `alone` is what the page said when the person decided: if that is
 *  no longer true, leaving would mean something else now, so nothing is deleted ("changed"). */
export async function leaveBookFor(
  db: Db,
  { coupleSpaceId, userId }: Actor,
  choice: { alone: boolean; deleteMyPhotos: boolean },
): Promise<"left" | "book-deleted" | "changed"> {
  return db.$transaction(async (tx) => {
    const book = await lockBook(tx, { coupleSpaceId, userId });
    if (!book) return "book-deleted"; // a second tap: it is done already
    if (!book.isMember) return "left";
    const { partnerId } = book;
    if (choice.alone !== (partnerId === null)) return "changed";
    if (partnerId === null) {
      await deleteBook(tx, coupleSpaceId, [userId]);
      return "book-deleted";
    }

    if (choice.deleteMyPhotos) await deleteAllWithFiles(tx, { coupleSpaceId, uploadedById: userId });
    await leaveBinFor(tx, { coupleSpaceId, userId });
    await forgetWhoPaid(tx, coupleSpaceId);
    await deleteLettersOf(tx, { coupleSpaceId, userId });
    // Chat, chatbot permissions, LINE link and membership go with the person (database cascade).
    await tx.user.delete({ where: { id: userId } });
    await tx.coupleMember.update({ where: { userId: partnerId }, data: { role: "owner" } });
    // Whoever joins later must not find an old request, and an old invite must not let anyone back in.
    await tx.coupleSpace.update({ where: { id: coupleSpaceId }, data: { ownerId: partnerId, ...NO_REQUEST } });
    await tx.invite.deleteMany({ where: { coupleSpaceId } });
    await recordAudit(tx, { coupleSpaceId, userId: null, action: "member.leave" });
    return "left";
  }, PATIENT);
}

/** Who paid what stands between these two people. Whoever joins later must not seem to owe money for it. */
async function forgetWhoPaid(tx: Tx, coupleSpaceId: string): Promise<void> {
  const inBook = { trip: { coupleSpaceId } };
  await tx.payback.deleteMany({ where: inBook });
  await tx.budgetItem.updateMany({
    where: { ...inBook, OR: [{ paidById: { not: null } }, { paidForId: { not: null } }] },
    data: { paidById: null, paidForId: null },
  });
}

/** Asks the partner to agree to deleting the book. Nothing is deleted yet. Of two requests at the
 *  same moment the first one counts; the other person then has to agree to it. */
export async function requestBookDeletionFor(db: Db, actor: Actor): Promise<"asked" | "changed"> {
  return db.$transaction(async (tx) => {
    const book = await lockBook(tx, actor);
    if (!book?.isMember || !book.partnerId) return "changed";
    if (book.askedBy) return book.askedBy === actor.userId ? "asked" : "changed";
    await tx.coupleSpace.update({
      where: { id: actor.coupleSpaceId },
      data: { deletionRequestedById: actor.userId, deletionRequestedAt: new Date() },
    });
    await recordAudit(tx, { ...actor, action: "book.delete-request" });
    return "asked";
  });
}

/** Ends the request: the one who asked takes it back, or the partner wants to keep the book. */
export async function cancelBookDeletionFor(db: Db, actor: Actor): Promise<"taken-back" | "kept" | "changed"> {
  return db.$transaction(async (tx) => {
    const book = await lockBook(tx, actor);
    if (!book?.isMember || !book.askedBy) return "changed";
    await tx.coupleSpace.update({ where: { id: actor.coupleSpaceId }, data: NO_REQUEST });
    await recordAudit(tx, { ...actor, action: "book.delete-cancel" });
    return book.askedBy === actor.userId ? "taken-back" : "kept";
  });
}

/** Deletes the whole book, but only if the OTHER person in it has asked for that and still wants it. */
export async function agreeToBookDeletionFor(db: Db, actor: Actor): Promise<"book-deleted" | "changed"> {
  return db.$transaction(async (tx) => {
    const book = await lockBook(tx, actor);
    if (!book) return "book-deleted"; // a second tap: it is done already
    if (!book.isMember || !book.partnerId || book.askedBy !== book.partnerId) return "changed";
    await deleteBook(tx, actor.coupleSpaceId, [actor.userId, book.partnerId]);
    return "book-deleted";
  }, PATIENT);
}

/** Lets nobody else change the book until the transaction ends, and says how things are now. */
async function lockBook(tx: Tx, { coupleSpaceId, userId }: Actor) {
  await holdBookAlone(tx, coupleSpaceId);
  const book = await tx.coupleSpace.findUnique({
    where: { id: coupleSpaceId },
    select: { deletionRequestedById: true, members: { select: { userId: true } } },
  });
  if (!book) return null;
  const members = book.members.map((member) => member.userId);
  return {
    askedBy: book.deletionRequestedById,
    isMember: members.includes(userId),
    partnerId: members.find((id) => id !== userId) ?? null,
  };
}

/** Everything goes: pictures and their files, trips, the bin, chats, invites, the log, and the people. */
async function deleteBook(tx: Tx, coupleSpaceId: string, memberIds: string[]): Promise<void> {
  await deleteAllWithFiles(tx, { coupleSpaceId });
  await tx.coupleSpace.delete({ where: { id: coupleSpaceId } });
  await tx.user.deleteMany({ where: { id: { in: memberIds } } });
}
