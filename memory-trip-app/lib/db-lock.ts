import type { Prisma } from "@/app/generated/prisma/client";

// The first line of every transaction that changes something in a book is one of these two. Everybody takes
// the book's row before anything else. If somebody took a trip or a photo first, they would wait for the one
// who is deleting the book, while that one waits for them: a deadlock, and one of the two gets an error page.
// https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-ROWS
type Tx = Pick<Prisma.TransactionClient, "$queryRaw">;

/** For changing what is in the book. Such changes take turns too: they share tags, covers and trips, so two at
 *  once could wait for each other. Look up what you are going to change after this line, not before it: the
 *  other person may just have deleted it. Reading goes on meanwhile. */
export async function holdBook(tx: Tx, coupleSpaceId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM "CoupleSpace" WHERE "id" = ${coupleSpaceId} FOR NO KEY UPDATE`;
}

/** For changing who is in the book, or deleting it. Waits for all others and keeps them out until the end. */
export async function holdBookAlone(tx: Tx, coupleSpaceId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM "CoupleSpace" WHERE "id" = ${coupleSpaceId} FOR UPDATE`;
}

/** For a transaction that can have a lot to do. A trip or a book with thousands of photos can take longer than the
 *  default of 5 seconds. */
export const PATIENT = { timeout: 60_000, maxWait: 10_000 };
