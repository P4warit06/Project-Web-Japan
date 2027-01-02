// Reads a year (see places/core.ts for the design notes). What belongs to it is decided in year.ts.
import type { Prisma } from "@/app/generated/prisma/client";
import type { Db } from "@/lib/db-client";
import type { Actor } from "@/features/audit/core";
import { peopleOf } from "@/features/auth/members";
import { MAX_BOOK_MEMORIES, MAX_BOOK_PHOTOS } from "@/features/book/types";
import { getSomeMediaFor } from "@/features/media/core";
import { mediaSelect, oldestPhotoFirst, toMediaDTO, withHearts } from "@/features/media/mapper";
import type { Hearts } from "@/features/media/types";
import { toVoices, voicesSelect } from "@/features/memories/core";
import { listTripHeadsFor } from "@/features/trips/core";
import type { TripHead } from "@/features/trips/types";
import { toYearBook } from "./book";
import type { LookBack, YearBook, YearDTO } from "./types";
import { arrangeYear, choose, inYear, lookBack, photosToRead, tripsIn, withPhotos, yearsWithSomething, yearToLookBackOn, type Dated, type DatedMemory } from "./year";

const oldestMemoryFirst = [{ happenedAt: "asc" }, { id: "asc" }] satisfies Prisma.MemoryEntryOrderByWithRelationInput[];

/** Of every memory and photo of the year only a few bytes, to count them and to choose those that are shown. */
async function readDated(db: Db, coupleSpaceId: string, year: number, ofPhotos?: Prisma.MediaAssetWhereInput): Promise<{ memories: DatedMemory[]; photos: Dated[] }> {
  const [memories, photos] = await Promise.all([
    db.memoryEntry.findMany({
      where: { trip: { coupleSpaceId }, happenedAt: inYear(year) },
      select: { id: true, tripId: true, title: true, happenedAt: true, _count: { select: { sides: { where: { heart: true } } } } },
      orderBy: oldestMemoryFirst,
    }),
    db.mediaAsset.findMany({
      where: { ...ofPhotos, coupleSpaceId, takenAt: inYear(year) },
      select: { id: true, tripId: true, memoryEntryId: true, takenAt: true, _count: { select: { hearts: true } } },
      orderBy: oldestPhotoFirst,
    }),
  ]);
  return {
    memories: memories.map(({ id, tripId, title, happenedAt, _count }) => ({ id, tripId, title, at: happenedAt.toISOString(), hearts: _count.sides })),
    photos: photos.map(({ id, tripId, memoryEntryId, takenAt, _count }) => ({
      id, tripId, at: takenAt!.toISOString(), hearts: _count.hearts, isLoose: memoryEntryId === null,
    })),
  };
}

/** `today` is the date where the person is who looks: "YYYY-MM-DD" (lib/today.ts). */
export async function getYearFor(db: Db, coupleSpaceId: string, year: number, today: string): Promise<YearDTO> {
  const [trips, dated, undated] = await Promise.all([
    listTripHeadsFor(db, coupleSpaceId),
    readDated(db, coupleSpaceId, year),
    db.mediaAsset.groupBy({ by: ["tripId"], where: { coupleSpaceId, takenAt: null }, _count: { _all: true } }),
  ]);
  const found = arrangeYear({ year, today, trips, ...dated, undated: new Map(undated.map(({ tripId, _count }) => [tripId, _count._all])) });
  return withPhotos(found, await getSomeMediaFor(db, coupleSpaceId, photosToRead(found)));
}

/** The years with something in them, the latest first. */
export async function listYearsFor(db: Db, coupleSpaceId: string, today: string): Promise<number[]> {
  const [trips, dated] = await Promise.all([
    listTripHeadsFor(db, coupleSpaceId),
    db.$queryRaw<{ year: number }[]>`
      SELECT extract(year FROM "takenAt")::int AS "year" FROM "MediaAsset" WHERE "coupleSpaceId" = ${coupleSpaceId} AND "takenAt" IS NOT NULL
      UNION
      SELECT extract(year FROM m."happenedAt")::int FROM "MemoryEntry" m JOIN "Trip" t ON t."id" = m."tripId" WHERE t."coupleSpaceId" = ${coupleSpaceId}`,
  ]);
  return yearsWithSomething(trips, dated.map(({ year }) => year), today);
}

/** Around New Year: the year to look back on, if it has anything. The rest of the year it asks nothing. */
export async function lookBackFor(db: Db, coupleSpaceId: string, trips: Promise<TripHead[]>, today: string): Promise<LookBack | null> {
  const year = yearToLookBackOn(today);
  if (year === null) return null;
  const [heads, photo, memory] = await Promise.all([
    trips,
    db.mediaAsset.findFirst({ where: { coupleSpaceId, takenAt: inYear(year) }, select: { id: true } }),
    db.memoryEntry.findFirst({ where: { trip: { coupleSpaceId }, happenedAt: inYear(year) }, select: { id: true } }),
  ]);
  return lookBack(heads, today, photo !== null || memory !== null);
}

/** `hearts`: only photos with these, as in the book of a trip. */
export async function getYearBookFor(db: Db, { coupleSpaceId, userId }: Actor, year: number, today: string, hearts?: Hearts): Promise<YearBook> {
  const [heads, people, dated] = await Promise.all([
    listTripHeadsFor(db, coupleSpaceId),
    peopleOf(db, coupleSpaceId),
    readDated(db, coupleSpaceId, year, hearts && withHearts(hearts, userId)),
  ]);
  const ids = {
    trips: tripsIn(year, heads, today, [...dated.memories, ...dated.photos]),
    memories: choose(dated.memories, MAX_BOOK_MEMORIES).map(({ id }) => id),
    photos: choose(dated.photos, MAX_BOOK_PHOTOS).map(({ id }) => id),
  };
  const [trips, memories, media] = await Promise.all([
    db.trip.findMany({ where: { id: { in: ids.trips }, coupleSpaceId }, select: { id: true, description: true, cover: { select: mediaSelect } } }),
    db.memoryEntry.findMany({
      where: { id: { in: ids.memories }, trip: { coupleSpaceId } },
      select: { id: true, tripId: true, title: true, content: true, happenedAt: true, ...voicesSelect },
      orderBy: oldestMemoryFirst,
    }),
    db.mediaAsset.findMany({ where: { id: { in: ids.photos }, coupleSpaceId }, select: mediaSelect, orderBy: oldestPhotoFirst }),
  ]);
  const headOf = new Map(heads.map((head) => [head.id, head]));
  return toYearBook({
    year,
    people: people.map(({ name }) => name),
    trips: trips
      .sort((a, b) => ids.trips.indexOf(a.id) - ids.trips.indexOf(b.id))
      .map(({ id, description, cover }) => ({ ...headOf.get(id)!, description, cover: cover && toMediaDTO(cover) })),
    memories: memories.map((m) => ({ ...m, ...toVoices(m), happenedAt: m.happenedAt.toISOString() })),
    media: media.map(toMediaDTO),
    photoCount: dated.photos.length,
    missing: { memories: dated.memories.length - ids.memories.length, photos: dated.photos.length - ids.photos.length },
  });
}
