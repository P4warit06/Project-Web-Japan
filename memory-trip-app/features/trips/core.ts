// Trip data logic (see places/core.ts for the design notes).
import type { Db } from "@/lib/db-client";
import { holdBook } from "@/lib/db-lock";
import { recordAudit, type Actor } from "@/features/audit/core";
import { onlyChanges } from "@/features/common/form-values";
import { PAGE_SIZE, toPage } from "@/features/common/pagination";
import type { Page } from "@/features/common/types";
import { deletePhotoRows } from "@/features/media/files";
import { mediaSelect, toMediaDTO } from "@/features/media/mapper";
import { thumbUrl } from "@/features/media/urls";
import { memorySelect, pruneUnusedTags, toMemoryDTO } from "@/features/memories/core";
import { placeSelect, toPlaceDTO } from "@/features/places/core";
import { movedBy } from "@/features/plan/days";
import type { TripDetail, TripHead, TripSummary } from "./types";

export type TripInput = {
  title: string;
  description: string | null;
  startDate: Date | null;
  endDate: Date | null;
};

export const dateOnly = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

const toDates = ({ startDate, endDate }: Pick<TripInput, "startDate" | "endDate">) => ({
  startDate: dateOnly(startDate),
  endDate: dateOnly(endDate),
});

export const summarySelect = {
  id: true,
  title: true,
  startDate: true,
  endDate: true,
  coverMediaId: true,
  _count: { select: { places: true, memories: true } },
} as const;

type SummaryRow = {
  id: string;
  title: string;
  startDate: Date | null;
  endDate: Date | null;
  coverMediaId: string | null;
  _count: { places: number; memories: number };
};

export function toTripSummary(t: SummaryRow): TripSummary {
  return {
    id: t.id,
    title: t.title,
    startDate: dateOnly(t.startDate),
    endDate: dateOnly(t.endDate),
    placeCount: t._count.places,
    memoryCount: t._count.memories,
    coverThumbUrl: t.coverMediaId ? thumbUrl(t.coverMediaId) : null,
  };
}

// Trips without a start date go last on SQLite AND PostgreSQL (their NULL order differs).
export const tripOrder = [
  { startDate: { sort: "desc", nulls: "last" } },
  { createdAt: "desc" },
  { id: "desc" },
] as const;

export async function listTripsFor(
  db: Db,
  coupleSpaceId: string,
  cursor?: string,
): Promise<Page<TripSummary>> {
  if (cursor && !(await db.trip.findFirst({ where: { id: cursor, coupleSpaceId }, select: { id: true } }))) {
    return { items: [], nextCursor: null };
  }
  const rows = await db.trip.findMany({
    where: { coupleSpaceId },
    select: summarySelect,
    orderBy: [...tripOrder],
    take: PAGE_SIZE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  return toPage(rows, toTripSummary);
}

export async function getTripFor(
  db: Db,
  coupleSpaceId: string,
  tripId: string,
): Promise<TripDetail | null> {
  const t = await db.trip.findFirst({
    where: { id: tripId, coupleSpaceId },
    select: {
      ...summarySelect,
      description: true,
      places: { select: placeSelect, orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
      memories: {
        select: memorySelect,
        orderBy: [{ happenedAt: "desc" }, { id: "desc" }],
        take: 100,
      },
      media: {
        select: mediaSelect,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 200,
      },
    },
  });
  if (!t) return null;
  return {
    ...toTripSummary(t),
    description: t.description,
    places: t.places.map(toPlaceDTO),
    memories: t.memories.map(toMemoryDTO),
    media: t.media.map(toMediaDTO),
  };
}

export async function getTripHeadFor(db: Db, coupleSpaceId: string, tripId: string): Promise<TripHead | null> {
  const t = await db.trip.findFirst({
    where: { id: tripId, coupleSpaceId },
    select: { id: true, title: true, startDate: true, endDate: true },
  });
  return t && { ...t, ...toDates(t) };
}

/** Returns the new id. `newId`: see `createPlaceFor`. */
export async function createTripFor(
  db: Db,
  coupleSpaceId: string,
  input: TripInput,
  newId?: string,
): Promise<string> {
  const trip = await db.trip.upsert({
    where: { id: newId ?? "", coupleSpaceId },
    create: { ...input, id: newId, coupleSpaceId },
    update: {},
    select: { id: true },
  });
  return trip.id;
}

/** Returns false if the trip is not in this couple space. When the whole trip moves, its plan moves with it: what
 *  was on day 2 is on day 2 again. `was`: see `updatePlaceFor`. */
export async function updateTripFor(
  db: Db,
  coupleSpaceId: string,
  id: string,
  input: TripInput,
  was?: TripInput,
): Promise<boolean> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const trip = await tx.trip.findFirst({ where: { id, coupleSpaceId }, select: { startDate: true, endDate: true } });
    if (!trip) return false;
    const changes = onlyChanges(input, was, ["startDate", "endDate"]);
    await tx.trip.update({ where: { id }, data: changes, select: { id: true } });
    const days = movedBy(toDates(trip), toDates({ ...trip, ...changes }));
    if (days !== 0) {
      await tx.$executeRaw`UPDATE "PlanItem" SET "day" = "day" + make_interval(days => ${days}::int) WHERE "tripId" = ${id}`;
    }
    return true;
  });
}

/** Deletes the trip with its places, memories and photos. False if not in this couple space. */
export async function deleteTripFor(db: Db, actor: Actor, id: string): Promise<boolean> {
  const { coupleSpaceId } = actor;
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    // The lock lets an upload to this trip finish first, or fail: no photo can slip in unseen.
    const [trip] = await tx.$queryRaw<unknown[]>`
      SELECT 1 FROM "Trip" WHERE "id" = ${id} AND "coupleSpaceId" = ${coupleSpaceId} FOR UPDATE`;
    if (!trip) return false;
    await deletePhotoRows(tx, { coupleSpaceId, tripId: id });
    await tx.trip.delete({ where: { id } }); // places and memories go with it (database cascade)
    await pruneUnusedTags(tx, coupleSpaceId);
    await recordAudit(tx, { ...actor, action: "trip.delete", resource: { type: "trip", id } });
    return true;
  });
}
