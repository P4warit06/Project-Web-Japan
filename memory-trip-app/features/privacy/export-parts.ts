// A large book is downloaded in parts. A part is a span of time: all photos added from one border up
// to the next. The moment a photo was added never changes, so whatever somebody edits or deletes
// between two parts, no photo can slip from one that is still to come into one that is done.
import type { Db } from "@/lib/db-client";

/** One download may take 5 minutes (app/api/export/route.ts). 500 photos are about 250 MB, which
 *  needs a connection of 7 Mbit/s. */
export const PHOTOS_PER_PART = 500;
/** The last part also takes the photos that were added after the page was opened, up to a point. */
export const MAX_PHOTOS_IN_PART = PHOTOS_PER_PART + 100;

/** Photos added at `from` or later, and before `to` (milliseconds). */
export type Part = { number: number; parts: number; from: number; to: number };

/** The moments at which a new part begins. Empty if one part is enough. */
export async function partBordersFor(db: Db, coupleSpaceId: string): Promise<number[]> {
  const rows = await db.$queryRaw<{ createdAt: Date }[]>`
    SELECT DISTINCT "createdAt" FROM (
      SELECT "createdAt", row_number() OVER (ORDER BY "createdAt", "id") AS "n"
      FROM "MediaAsset" WHERE "coupleSpaceId" = ${coupleSpaceId}
    ) AS photos
    WHERE "n" > 1 AND "n" % ${PHOTOS_PER_PART} = 1
    ORDER BY "createdAt"`;
  return rows.map((row) => row.createdAt.getTime());
}

export const partQuery = (borders: number[], number: number) => `part=${number}&borders=${borders.join(",")}`;

/** What a button asks for. It says only which span of time, never whose photos. Null if it makes no
 *  sense: the page does not have such a button. */
export function readPart(query: URLSearchParams): Part | null {
  const borders = (query.get("borders") || null)?.split(",").map(Number) ?? [];
  const number = Number(query.get("part") ?? 1);
  const parts = borders.length + 1;
  const inOrder = borders.every((border, i) => Number.isSafeInteger(border) && border > (borders[i - 1] ?? 0));
  if (!inOrder || !Number.isInteger(number) || number < 1 || number > parts) return null;
  return { number, parts, from: borders[number - 2] ?? -Infinity, to: borders[number - 1] ?? Infinity };
}
