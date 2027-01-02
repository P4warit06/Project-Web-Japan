// The bin (M21). What somebody deletes lies here for 30 days and can come back, for both of them alike. Who deleted it
// is not said anywhere. Pure of Next.js.
import type { Prisma } from "@/app/generated/prisma/client";
import { recordAudit, type Actor } from "@/features/audit/core";
import { PAGE_SIZE, toPage } from "@/features/common/pagination";
import type { Page } from "@/features/common/types";
import { oldestPhotoFirst } from "@/features/media/mapper";
import type { Db } from "@/lib/db-client";
import { holdBook, PATIENT } from "@/lib/db-lock";
import type { StorageProvider } from "@/lib/storage/types";
import { takeOut, withoutPerson } from "./pack";
import { booksWithOldEntries, daysLeft, deleteEntries, deleteOldEntries, resourcesOf, stillThere } from "./rows";
import type { BinEntryDTO, BinKind, BinProblem } from "./types";
import { binThumbUrl } from "./urls";

type Tx = Prisma.TransactionClient;

const SMALL_PICTURES = 4;

// Never `content` here: it can be large.
const entrySelect = {
  id: true,
  kind: true,
  tripId: true,
  memoryId: true,
  bookingId: true,
  title: true,
  memories: true,
  deletedAt: true,
  photos: { select: { id: true }, orderBy: oldestPhotoFirst, take: SMALL_PICTURES },
  _count: { select: { photos: true } },
} satisfies Prisma.BinEntrySelect;

type EntryRow = Prisma.BinEntryGetPayload<{ select: typeof entrySelect }>;

/** Says of each entry from which trip it is, as that trip is called now, and whether the trip is in the bin as well. */
async function toDTOs(db: Db, coupleSpaceId: string, rows: EntryRow[]): Promise<BinEntryDTO[]> {
  const tripId = { in: rows.map((row) => row.tripId) };
  const [trips, inBin] = await Promise.all([
    db.trip.findMany({ where: { coupleSpaceId, id: tripId }, select: { id: true, title: true } }),
    db.binEntry.findMany({ where: { coupleSpaceId, kind: "trip", tripId }, select: { tripId: true, title: true } }),
  ]);
  const titles = new Map(trips.map((trip) => [trip.id, trip.title]));
  const titlesInBin = new Map(inBin.map((trip) => [trip.tripId, trip.title]));
  return rows.map(({ id, kind, tripId, memoryId, bookingId, title, memories, deletedAt, photos, _count }) => ({
    id,
    kind: kind as BinKind, // a CHECK in the database allows nothing else
    tripId,
    tripTitle: titles.get(tripId) ?? titlesInBin.get(tripId) ?? "",
    needsTrip: kind !== "trip" && !titles.has(tripId),
    memory: memoryId ? { id: memoryId, title: title ?? "" } : null,
    booking: bookingId ? { id: bookingId, title: title ?? "" } : null,
    memories,
    photos: _count.photos,
    some: photos.map((photo) => ({ id: photo.id, thumbUrl: binThumbUrl(photo.id) })),
    deletedAt: deletedAt.toISOString(),
    daysLeft: daysLeft(deletedAt),
  }));
}

/** What was deleted last comes first. */
export async function listBinFor(db: Db, coupleSpaceId: string, cursor?: string): Promise<Page<BinEntryDTO>> {
  const where = { coupleSpaceId, ...stillThere() };
  if (cursor && !(await db.binEntry.count({ where: { id: cursor, ...where } }))) return { items: [], nextCursor: null };
  const rows = await db.binEntry.findMany({
    where,
    select: entrySelect,
    orderBy: [{ deletedAt: "desc" }, { id: "desc" }],
    take: PAGE_SIZE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  const page = toPage(rows, (row) => row);
  return { ...page, items: await toDTOs(db, coupleSpaceId, page.items) };
}

/** Null if it is not in the bin of this book (any more). */
export async function getBinEntryFor(db: Db, coupleSpaceId: string, id: string): Promise<BinEntryDTO | null> {
  const row = await db.binEntry.findFirst({ where: { id, coupleSpaceId, ...stillThere() }, select: entrySelect });
  return row && (await toDTOs(db, coupleSpaceId, [row]))[0];
}

/** The small picture of a photo in the bin. Null if missing OR not in this book. */
export async function readBinThumbFor(db: Db, storage: StorageProvider, coupleSpaceId: string, photoId: string) {
  const photo = await db.binPhoto.findFirst({
    where: { id: photoId, coupleSpaceId, entry: stillThere() },
    select: { thumbnailKey: true, mimeType: true },
  });
  const data = photo && (await storage.get(photo.thumbnailKey));
  return data ? { data, mimeType: photo.mimeType } : null;
}

/** Everything is as it was before the deletion, under the same addresses. Null: done. */
export async function bringBackFor(db: Db, actor: Actor, id: string): Promise<BinProblem | null> {
  const { coupleSpaceId } = actor;
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const entry = await tx.binEntry.findFirst({
      where: { id, coupleSpaceId, ...stillThere() },
      include: { photos: { select: { id: true } } },
    });
    if (!entry) return "notFound";
    if (entry.kind !== "trip" && !(await tx.trip.count({ where: { id: entry.tripId, coupleSpaceId } }))) return "tripFirst";
    await takeOut(tx, entry);
    await tx.binEntry.delete({ where: { id } });
    await recordAudit(tx, { ...actor, action: "bin.bring-back", resource: resourcesOf(entry) });
    return null;
  }, PATIENT);
}

/** Deletes an entry for good. What came from a trip cannot come back without it, so it goes with the trip. False: it was
 *  not in the bin any more. Perhaps the other one has just brought it back, so nobody may say "deleted" then. */
export async function deleteForGoodFor(db: Db, actor: Actor, id: string): Promise<boolean> {
  const { coupleSpaceId } = actor;
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const entry = await tx.binEntry.findFirst({ where: { id, coupleSpaceId }, select: { kind: true, tripId: true } });
    if (!entry) return false;
    const gone = await deleteEntries(tx, coupleSpaceId, entry.kind === "trip" ? { tripId: entry.tripId } : { id });
    await recordAudit(tx, { ...actor, action: "bin.delete", resource: gone });
    return true;
  }, PATIENT);
}

/** Deletes everything for good that was in the bin when the person looked. `until`: the newest thing they saw. What the
 *  other one has deleted since then stays. */
export async function emptyBinFor(db: Db, actor: Actor, until: Date): Promise<void> {
  const { coupleSpaceId } = actor;
  await db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const gone = await deleteEntries(tx, coupleSpaceId, { deletedAt: { lte: until } });
    await recordAudit(tx, { ...actor, action: "bin.delete", resource: gone });
  }, PATIENT);
}

/** Once a day, for the books where nobody has deleted anything since. */
export async function emptyOldBins(db: Db): Promise<void> {
  for (const coupleSpaceId of await booksWithOldEntries(db)) {
    await db.$transaction(async (tx) => {
      await holdBook(tx, coupleSpaceId);
      await deleteOldEntries(tx, coupleSpaceId);
    }, PATIENT);
  }
}

/** Somebody leaves the book. The bin stays with the other one, without anything that is that person's alone. */
export async function leaveBinFor(tx: Tx, { coupleSpaceId, userId }: Actor): Promise<void> {
  // If that person wanted their photos to go, some entries may hold nothing any more.
  await tx.binEntry.deleteMany({ where: { coupleSpaceId, kind: "photos", photos: { none: {} } } });
  const entries = await tx.binEntry.findMany({ where: { coupleSpaceId, kind: { in: ["trip", "memory"] } }, select: { id: true, content: true } });
  for (const { id, content } of entries) {
    await tx.binEntry.update({ where: { id }, data: { content: withoutPerson(content, userId) } });
  }
}
