import type { Db } from "@/lib/db-client";
import { fullUrl, thumbUrl } from "@/features/media/urls";
import { memorySelect, toMemoryDTO } from "@/features/memories/core";
import { dateOnly, toTripSummary, tripOrder } from "@/features/trips/core";
import { chooseMemories, MOST_MEMORIES, tripDays, tripForMemory, yearWindows, type YearWindow } from "./days";
import type { Dashboard, PastMemory } from "./types";

/** `today` is the date where the person is who looks: "YYYY-MM-DD" (lib/today.ts). */
export async function getDashboardFor(db: Db, coupleSpaceId: string, today: string): Promise<Dashboard> {
  const [latestTrips, memories, allTrips, placeCount, memoryCount, pastMemories] = await Promise.all([
    db.trip.findMany({
      where: { coupleSpaceId },
      select: {
        id: true, title: true, startDate: true, endDate: true, coverMediaId: true,
        _count: { select: { places: true, memories: true } },
      },
      orderBy: [...tripOrder],
      take: 3,
    }),
    db.memoryEntry.findMany({
      where: { trip: { coupleSpaceId } },
      select: memorySelect,
      orderBy: [{ happenedAt: "desc" }, { id: "desc" }],
      take: 5,
    }),
    // Dates and titles of all trips, which also count them: a few bytes for each, and no second question
    // for the trip you are on, the next one and the last one.
    db.trip.findMany({
      where: { coupleSpaceId },
      select: { id: true, title: true, startDate: true, endDate: true },
      orderBy: [...tripOrder],
    }),
    db.place.count({ where: { trip: { coupleSpaceId } } }),
    db.memoryEntry.count({ where: { trip: { coupleSpaceId } } }),
    findPastMemories(db, coupleSpaceId, yearWindows(today)),
  ]);
  const trips = allTrips.map((t) => ({ ...t, startDate: dateOnly(t.startDate), endDate: dateOnly(t.endDate) }));
  return {
    latestTrips: latestTrips.map(toTripSummary),
    recentMemories: memories.map(toMemoryDTO),
    counts: { trips: trips.length, places: placeCount, memories: memoryCount },
    tripDays: tripDays(trips, today),
    memoryTripId: tripForMemory(trips, today)?.id ?? null,
    memoryDay: chooseMemories(pastMemories),
  };
}

const CONTENT_START = 400; // more than the few lines that are shown

type PastMemoryRow = Omit<PastMemory, "happenedAt" | "photo"> & {
  happenedAt: Date;
  photoId: string | null;
  width: number;
  height: number;
};

/** The best few memories of every trip in every window.
 *
 *  In SQL, because with "one of these sixty windows" as a Prisma filter PostgreSQL read every memory of every
 *  book. This way it looks up the first and the last memory of each trip in the index, and then only the windows
 *  between them. */
async function findPastMemories(db: Db, coupleSpaceId: string, windows: YearWindow[]): Promise<PastMemory[]> {
  const rows = await db.$queryRaw<PastMemoryRow[]>`
    SELECT m.*, t."id" AS "tripId", t."title" AS "tripTitle", w."yearsAgo", photo."photoId", photo."width", photo."height"
    FROM "Trip" t
    CROSS JOIN LATERAL (
      SELECT min("happenedAt") AS "first", max("happenedAt") AS "last" FROM "MemoryEntry" WHERE "tripId" = t."id"
    ) span
    JOIN jsonb_to_recordset(${JSON.stringify(windows)}::jsonb)
      AS w("yearsAgo" int, "from" timestamp, "to" timestamp, "dayFrom" timestamp, "dayTo" timestamp)
      ON w."from" <= span."last" AND span."first" < w."to"
    CROSS JOIN LATERAL (
      SELECT "id", "title", left("content", ${CONTENT_START}::int) AS "content", "happenedAt",
        "happenedAt" >= w."dayFrom" AND "happenedAt" < w."dayTo" AS "onTheDay"
      FROM "MemoryEntry" e
      WHERE "tripId" = t."id" AND "happenedAt" >= w."from" AND "happenedAt" < w."to"
      ORDER BY "onTheDay" DESC, EXISTS (SELECT 1 FROM "MediaAsset" WHERE "memoryEntryId" = e."id") DESC, "happenedAt", "id"
      LIMIT ${MOST_MEMORIES}
    ) m
    LEFT JOIN LATERAL (
      SELECT "id" AS "photoId", "width", "height" FROM "MediaAsset" WHERE "memoryEntryId" = m."id"
      ORDER BY "takenAt" NULLS LAST, "createdAt", "id" LIMIT 1
    ) photo ON true
    WHERE t."coupleSpaceId" = ${coupleSpaceId}`;
  return rows.map(({ photoId, width, height, happenedAt, ...memory }) => ({
    ...memory,
    happenedAt: happenedAt.toISOString(),
    photo: photoId ? { thumbUrl: thumbUrl(photoId), fullUrl: fullUrl(photoId), width, height } : null,
  }));
}
