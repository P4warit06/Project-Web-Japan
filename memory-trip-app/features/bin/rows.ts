// What the rest of the bin is built on: pictures change their table, and entries go for good together with their files.
// Call all of these in a transaction that holds the book.
import { Prisma } from "@/app/generated/prisma/client";
import type { Resource } from "@/features/audit/core";
import { deleteRowsWithFiles } from "@/features/media/files";
import { BIN_DAYS, type BinKind } from "./types";

type Tx = Prisma.TransactionClient;

/** A table with pictures, and the one where they lie in the bin. That has all columns of the first, so that a picture
 *  comes back as it was. */
const pair = (table: string, inBin: string, columns: object) => ({
  table: Prisma.raw(`"${table}"`),
  inBin: Prisma.raw(`"${inBin}"`),
  columns: Prisma.raw(Object.keys(columns).map((name) => `"${name}"`).join(", ")),
});
const PHOTOS = pair("MediaAsset", "BinPhoto", Prisma.MediaAssetScalarFieldEnum);
const TICKETS = pair("Ticket", "BinTicket", Prisma.TicketScalarFieldEnum);

const moveIntoBin = (tx: Tx, { table, inBin, columns }: typeof PHOTOS, entryId: string, which: Prisma.Sql) =>
  tx.$executeRaw`
    WITH gone AS (DELETE FROM ${table} WHERE ${which} RETURNING ${columns})
    INSERT INTO ${inBin} ("entryId", ${columns}) SELECT ${entryId}, ${columns} FROM gone`;

const moveBack = (tx: Tx, { table, inBin, columns }: typeof PHOTOS, entryId: string) =>
  tx.$executeRaw`
    WITH gone AS (DELETE FROM ${inBin} WHERE "entryId" = ${entryId} RETURNING ${columns})
    INSERT INTO ${table} (${columns}) SELECT ${columns} FROM gone`;

/** Moves photos of a trip (all of them, or only some) into an entry, and the hearts on them. */
export async function movePhotosIntoBin(tx: Tx, entryId: string, tripId: string, ids?: string[]): Promise<void> {
  const hearts = await tx.photoHeart.findMany({ where: { media: { tripId, ...(ids && { id: { in: ids } }) } } });
  await moveIntoBin(tx, PHOTOS, entryId, Prisma.sql`"tripId" = ${tripId} AND ${ids ? Prisma.sql`"id" = ANY(${ids})` : Prisma.sql`true`}`);
  await tx.binPhotoHeart.createMany({ data: hearts });
}

/** Moves them back into their trip, which has to be there. Each goes into the memory it was in, if that is there too. */
export async function movePhotosBack(tx: Tx, entryId: string): Promise<void> {
  await tx.$executeRaw`
    UPDATE "BinPhoto" p SET "memoryEntryId" = NULL
    WHERE "entryId" = ${entryId} AND NOT EXISTS (SELECT 1 FROM "MemoryEntry" m WHERE m."id" = p."memoryEntryId" AND m."tripId" = p."tripId")`;
  const hearts = await tx.binPhotoHeart.findMany({ where: { photo: { entryId } } });
  await moveBack(tx, PHOTOS, entryId);
  await tx.photoHeart.createMany({ data: hearts });
}

/** Moves the pictures of these bookings into an entry. */
export async function moveTicketsIntoBin(tx: Tx, entryId: string, bookingIds: string[]): Promise<void> {
  await moveIntoBin(tx, TICKETS, entryId, Prisma.sql`"bookingId" = ANY(${bookingIds})`);
}

/** Moves them back to their bookings, which have to be there. */
export async function moveTicketsBack(tx: Tx, entryId: string): Promise<void> {
  await moveBack(tx, TICKETS, entryId);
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

/** What the log says an entry was. Nothing of a booking: that never stands in the log. */
export function resourcesOf({ kind, tripId, memoryId, photos }: Named): Resource[] {
  if (kind === ("trip" satisfies BinKind)) return [{ type: "trip", id: tripId }];
  if (memoryId) return [{ type: "memory", id: memoryId }];
  return photos.map(({ id }) => ({ type: "photo", id }));
}

/** Deletes entries of one book for good and marks the files of their pictures (see media/files.ts). Returns what it was. */
export async function deleteEntries(tx: Tx, coupleSpaceId: string, which: Omit<Prisma.BinEntryWhereInput, "coupleSpaceId"> = {}): Promise<Resource[]> {
  const entries = await tx.binEntry.findMany({
    where: { ...which, coupleSpaceId },
    select: { id: true, kind: true, tripId: true, memoryId: true, photos: { select: { id: true } } },
  });
  if (entries.length === 0) return [];
  const ids = entries.map(({ id }) => id);
  await deleteRowsWithFiles(tx, "BinPhoto", { entryId: ids });
  await deleteRowsWithFiles(tx, "BinTicket", { entryId: ids });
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
