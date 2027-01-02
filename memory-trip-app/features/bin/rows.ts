// What the rest of the bin is built on: photos change their table, and entries go for good together with their files.
// Call all of these in a transaction that holds the book.
import { Prisma } from "@/app/generated/prisma/client";
import type { Resource } from "@/features/audit/core";
import { deletePhotoRows } from "@/features/media/files";
import { BIN_DAYS, type BinKind } from "./types";

type Tx = Prisma.TransactionClient;

// All columns of a photo. BinPhoto has the same ones, so a photo comes back as it was.
const COLUMNS = Prisma.raw(Object.keys(Prisma.MediaAssetScalarFieldEnum).map((name) => `"${name}"`).join(", "));

/** Moves photos of a trip (all of them, or only some) into an entry. */
export async function movePhotosIntoBin(tx: Tx, entryId: string, tripId: string, ids?: string[]): Promise<void> {
  await tx.$executeRaw`
    WITH gone AS (
      DELETE FROM "MediaAsset" WHERE "tripId" = ${tripId} AND ${ids ? Prisma.sql`"id" = ANY(${ids})` : Prisma.sql`true`} RETURNING ${COLUMNS}
    )
    INSERT INTO "BinPhoto" ("entryId", ${COLUMNS}) SELECT ${entryId}, ${COLUMNS} FROM gone`;
}

/** Moves them back into their trip, which has to be there. Each goes into the memory it was in, if that is there too. */
export async function movePhotosBack(tx: Tx, entryId: string): Promise<void> {
  await tx.$executeRaw`
    UPDATE "BinPhoto" p SET "memoryEntryId" = NULL
    WHERE "entryId" = ${entryId} AND NOT EXISTS (SELECT 1 FROM "MemoryEntry" m WHERE m."id" = p."memoryEntryId" AND m."tripId" = p."tripId")`;
  await tx.$executeRaw`
    WITH gone AS (DELETE FROM "BinPhoto" WHERE "entryId" = ${entryId} RETURNING ${COLUMNS})
    INSERT INTO "MediaAsset" (${COLUMNS}) SELECT ${COLUMNS} FROM gone`;
}

const DAY_MS = 24 * 60 * 60_000;
const oldest = () => new Date(Date.now() - BIN_DAYS * DAY_MS);

/** Entries whose 30 days are not over, by the clock of the server. Nobody sees any others or brings them back. */
export const stillThere = () => ({ deletedAt: { gt: oldest() } });
const tooOld = () => ({ deletedAt: { lte: oldest() } });

/** 30 right after the deletion, 1 on the last day. */
export const daysLeft = (deletedAt: Date): number =>
  Math.min(BIN_DAYS, Math.ceil((deletedAt.getTime() - oldest().getTime()) / DAY_MS));

type Named = { kind: string; tripId: string; memoryId: string | null; photos: { id: string }[] };

/** What the log says an entry was. */
export function resourcesOf({ kind, tripId, memoryId, photos }: Named): Resource[] {
  if (kind === ("trip" satisfies BinKind)) return [{ type: "trip", id: tripId }];
  if (memoryId) return [{ type: "memory", id: memoryId }];
  return photos.map(({ id }) => ({ type: "photo", id }));
}

/** Deletes entries of one book for good and marks the files of their photos (see media/files.ts). Returns what it was. */
export async function deleteEntries(tx: Tx, coupleSpaceId: string, which: Omit<Prisma.BinEntryWhereInput, "coupleSpaceId"> = {}): Promise<Resource[]> {
  const entries = await tx.binEntry.findMany({
    where: { ...which, coupleSpaceId },
    select: { id: true, kind: true, tripId: true, memoryId: true, photos: { select: { id: true } } },
  });
  if (entries.length === 0) return [];
  const ids = entries.map(({ id }) => id);
  await deletePhotoRows(tx, { entryId: ids }, "BinPhoto");
  await tx.binEntry.deleteMany({ where: { id: { in: ids } } });
  return entries.flatMap(resourcesOf);
}

/** What has been there for 30 days goes. Nobody did that, so it is not in the log. */
export async function deleteOldEntries(tx: Tx, coupleSpaceId: string): Promise<void> {
  await deleteEntries(tx, coupleSpaceId, tooOld());
}

/** The books that have such entries. */
export async function booksWithOldEntries(tx: Pick<Tx, "binEntry">): Promise<string[]> {
  const rows = await tx.binEntry.findMany({ where: tooOld(), distinct: ["coupleSpaceId"], select: { coupleSpaceId: true } });
  return rows.map((row) => row.coupleSpaceId);
}
