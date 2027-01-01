// Photo data logic. Pure of Next.js: db, storage and the couple space are arguments, so tests
// can prove tenant isolation and that files are really removed.
import { randomUUID } from "node:crypto";
import { recordAudit, type Actor } from "@/features/audit/core";
import { PAGE_SIZE, toPage } from "@/features/common/pagination";
import type { Page } from "@/features/common/types";
import type { Prisma } from "@/app/generated/prisma/client";
import type { Db } from "@/lib/db-client";
import { holdBook } from "@/lib/db-lock";
import type { StorageProvider } from "@/lib/storage/types";
import { MediaError } from "./errors";
import { deletePhotoRows, expectUpload, finishUpload, undoUpload } from "./files";
import { processImage } from "./image";
import { mediaSelect, newestPhotoFirst, toMediaDTO } from "./mapper";
import { startOfDay } from "./taken-at";
import type { MediaDTO, MediaWithTrip, StillToTidy } from "./types";

const withTrip = { ...mediaSelect, trip: { select: { title: true } } } as const;

function toMediaWithTrip(row: Parameters<typeof toMediaDTO>[0] & { trip: { title: string } }): MediaWithTrip {
  return { ...toMediaDTO(row), tripTitle: row.trip.title };
}

/** Validates, re-encodes and stores one photo. Throws MediaError for expected failures. */
export async function createMediaFor(
  db: Db,
  storage: StorageProvider,
  { coupleSpaceId, userId }: Actor,
  input: { tripId: string; memoryId: string | null; file: Buffer; takenAt?: Date | null },
): Promise<MediaDTO> {
  const findTrip = async (tx: Pick<Db, "trip">) => {
    const trip = await tx.trip.findFirst({
      where: { id: input.tripId, coupleSpaceId, ...(input.memoryId && { memories: { some: { id: input.memoryId } } }) },
      select: { id: true, coverMediaId: true, memories: { where: { id: input.memoryId ?? "" }, select: { happenedAt: true } } },
    });
    if (!trip) throw new MediaError("errors.notFound", 404);
    return trip;
  };
  await findTrip(db); // first of all: no work for a photo that has no place here
  const image = await processImage(input.file);

  // Random keys: the original file name is never used for storage (no path tricks, no leaks).
  const base = `${coupleSpaceId}/${randomUUID()}`;
  const storageKey = `${base}.webp`;
  const thumbnailKey = `${base}-thumb.webp`;
  const keys = [storageKey, thumbnailKey];

  await expectUpload(db, keys);
  try {
    await storage.put(storageKey, image.full, image.mimeType);
    await storage.put(thumbnailKey, image.thumb, image.mimeType);
    const row = await db.$transaction(async (tx) => {
      await holdBook(tx, coupleSpaceId);
      const trip = await findTrip(tx); // again: the partner may have deleted it while the photo was on its way
      const photo = await tx.mediaAsset.create({
        data: {
          coupleSpaceId,
          tripId: trip.id,
          memoryEntryId: input.memoryId,
          uploadedById: userId,
          storageKey,
          thumbnailKey,
          mimeType: image.mimeType,
          sizeBytes: image.full.length,
          width: image.width,
          height: image.height,
          takenAt: input.takenAt ?? (trip.memories[0] && startOfDay(trip.memories[0].happenedAt)),
        },
        select: mediaSelect,
      });
      // The first photo of a trip becomes its cover automatically.
      if (!trip.coverMediaId) await tx.trip.update({ where: { id: trip.id }, data: { coverMediaId: photo.id } });
      await finishUpload(tx, keys);
      return photo;
    });
    return toMediaDTO(row);
  } catch (err) {
    // If even this fails, the files are still marked and a later run deletes them.
    await undoUpload(db, storage, keys).catch(() => {});
    throw err;
  }
}

export async function listMediaFor(
  db: Db,
  coupleSpaceId: string,
  opts: { tripId?: string; cursor?: string; only?: StillToTidy; size?: number } = {},
): Promise<Page<MediaWithTrip>> {
  const size = opts.size ?? PAGE_SIZE;
  const where = {
    coupleSpaceId,
    ...(opts.tripId ? { tripId: opts.tripId } : {}),
    ...(opts.only === "loose" ? { memoryEntryId: null } : {}),
    ...(opts.only === "undated" ? { takenAt: null } : {}),
  };
  const last = opts.cursor
    ? await db.mediaAsset.findFirst({ where: { id: opts.cursor, ...where }, select: { id: true, takenAt: true, createdAt: true } })
    : undefined;
  if (last === null) return { items: [], nextCursor: null };
  const rows = await db.mediaAsset.findMany({
    where: last ? { AND: [where, olderThan(last)] } : where,
    select: withTrip,
    orderBy: newestPhotoFirst,
    take: size + 1,
  });
  return toPage(rows, toMediaWithTrip, size);
}

/** Everything that comes after this photo in `newestPhotoFirst`. Written out, because it has to know that the photos
 *  without a date are the first ones. */
function olderThan({ id, takenAt, createdAt }: { id: string; takenAt: Date | null; createdAt: Date }): Prisma.MediaAssetWhereInput {
  const addedBefore = { takenAt, OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: id } }] };
  return { OR: [addedBefore, { takenAt: takenAt ? { lt: takenAt } : { not: null } }] };
}

/** Says from which day these photos are. The time a camera wrote stays, so they keep their order within the day.
 *  Null: the day is not known (any more). Returns how many photos were found in this couple space. */
export async function setPhotoDayFor(db: Db, coupleSpaceId: string, ids: string[], day: Date | null): Promise<number> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const where = { id: { in: ids }, coupleSpaceId };
    if (!day) return (await tx.mediaAsset.updateMany({ where, data: { takenAt: null } })).count;
    return tx.$executeRaw`
      UPDATE "MediaAsset" SET "takenAt" = ${day.toISOString().slice(0, 10)}::date + COALESCE("takenAt"::time, time '00:00')
      WHERE "id" = ANY(${ids}) AND "coupleSpaceId" = ${coupleSpaceId}`;
  });
}

export async function getMediaFor(db: Db, coupleSpaceId: string, id: string): Promise<MediaWithTrip | null> {
  const row = await db.mediaAsset.findFirst({ where: { id, coupleSpaceId }, select: withTrip });
  return row ? toMediaWithTrip(row) : null;
}

/** Image bytes for the authenticated route. Null if missing OR not in this couple space. */
export async function readMediaFileFor(
  db: Db,
  storage: StorageProvider,
  coupleSpaceId: string,
  id: string,
  size: "thumb" | "full",
): Promise<{ data: Buffer; mimeType: string } | null> {
  const row = await db.mediaAsset.findFirst({
    where: { id, coupleSpaceId },
    select: { storageKey: true, thumbnailKey: true, mimeType: true },
  });
  if (!row) return null;
  const data = await storage.get(size === "thumb" ? row.thumbnailKey : row.storageKey);
  return data ? { data, mimeType: row.mimeType } : null;
}

/** Deletes the photo and marks its files (see files.ts). Returns the trip id (for redirects), or null
 *  if not found in this couple space. */
export async function deleteMediaFor(db: Db, actor: Actor, id: string): Promise<string | null> {
  const { coupleSpaceId } = actor;
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const photo = await tx.mediaAsset.findFirst({ where: { id, coupleSpaceId }, select: { tripId: true } });
    if (!photo) return null;
    await deletePhotoRows(tx, { coupleSpaceId, id }); // the database clears covers that point at it (SetNull)
    await recordAudit(tx, { ...actor, action: "photo.delete", resource: { type: "photo", id } });
    return photo.tripId;
  });
}

/** Sets (or with mediaId=null clears) the cover. The photo must belong to that trip. */
export async function setTripCoverFor(
  db: Db,
  coupleSpaceId: string,
  tripId: string,
  mediaId: string | null,
): Promise<boolean> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    if (mediaId && !(await tx.mediaAsset.count({ where: { id: mediaId, tripId, coupleSpaceId } }))) return false;
    const { count } = await tx.trip.updateMany({ where: { id: tripId, coupleSpaceId }, data: { coverMediaId: mediaId } });
    return count > 0;
  });
}
