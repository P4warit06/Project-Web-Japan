import type { Prisma } from "@/app/generated/prisma/client";

/** First line of every transaction that changes something in a book. Leaving and deleting the book take
 *  the book's row before anything else; whoever took a trip or a photo first would wait for them while
 *  they wait for it (a deadlock, and one of the two gets an error page). Several people can hold the
 *  book at the same time: it only waits for somebody who is leaving or deleting. */
export async function holdBook(tx: Pick<Prisma.TransactionClient, "$queryRaw">, coupleSpaceId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM "CoupleSpace" WHERE "id" = ${coupleSpaceId} FOR KEY SHARE`;
}
