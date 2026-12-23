// A large book is downloaded in parts. Every photo has a number that never changes (MediaAsset.seq), and
// a part is a block of 500 numbers. So whatever somebody adds or deletes between two parts, no photo can
// slip from a part that is still to come into one that is done.
import type { Db } from "@/lib/db-client";

/** One download may take 5 minutes (app/api/export/route.ts). 500 photos are about 250 MB, which
 *  needs a connection of 7 Mbit/s. A book with no more photos than this comes in one piece. */
export const PHOTOS_PER_PART = 500;

export const blockOf = ({ seq }: { seq: number }) => Math.floor(seq / PHOTOS_PER_PART);

/** The blocks in which this book has photos, the oldest first. */
export async function blocksFor(db: Db, coupleSpaceId: string): Promise<number[]> {
  const rows = await db.$queryRaw<{ block: number }[]>`
    SELECT DISTINCT "seq" / ${PHOTOS_PER_PART}::int AS "block" FROM "MediaAsset"
    WHERE "coupleSpaceId" = ${coupleSpaceId} ORDER BY "block"`;
  return rows.map((row) => row.block);
}

/** For the file names and the texts: "part 2 of 3". */
export type Part = { number: number; parts: number };
