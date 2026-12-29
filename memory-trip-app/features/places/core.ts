// Place data logic. Pure of Next.js: `db` and `coupleSpaceId` are arguments so tests can
// prove tenant isolation. Every query is scoped through the trip's coupleSpaceId.
import type { Db } from "@/lib/db-client";
import { holdBook } from "@/lib/db-lock";
import { onlyChanges } from "@/features/common/form-values";
import { recordAudit, type Actor } from "@/features/audit/core";
import { PAGE_SIZE, toPage } from "@/features/common/pagination";
import type { Page } from "@/features/common/types";
import type { PlaceDTO, PlaceWithTrip } from "./types";

export type PlaceInput = {
  name: string;
  address: string | null;
  note: string | null;
  latitude: number | null;
  longitude: number | null;
};

type PlaceRow = {
  id: string;
  tripId: string;
  name: string;
  address: string | null;
  note: string | null;
  latitude: number | null;
  longitude: number | null;
};

export const placeSelect = {
  id: true,
  tripId: true,
  name: true,
  address: true,
  note: true,
  latitude: true,
  longitude: true,
} as const;

export function toPlaceDTO(p: PlaceRow): PlaceDTO {
  return {
    id: p.id,
    tripId: p.tripId,
    name: p.name,
    address: p.address,
    note: p.note,
    latitude: p.latitude,
    longitude: p.longitude,
  };
}

export async function listPlacesFor(
  db: Db,
  coupleSpaceId: string,
  cursor?: string,
): Promise<Page<PlaceWithTrip>> {
  const where = { trip: { coupleSpaceId } };
  if (cursor && !(await db.place.findFirst({ where: { id: cursor, ...where }, select: { id: true } }))) {
    return { items: [], nextCursor: null };
  }
  const rows = await db.place.findMany({
    where,
    select: { ...placeSelect, trip: { select: { title: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PAGE_SIZE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  return toPage(rows, (p) => ({ ...toPlaceDTO(p), tripTitle: p.trip.title }));
}

/** Returns the new id, or null if the trip is not in this couple space. `newId` comes from the form: if its first
 *  answer got lost and the same is sent again, it is there already and not written twice. */
export async function createPlaceFor(
  db: Db,
  coupleSpaceId: string,
  tripId: string,
  input: PlaceInput,
  newId?: string,
): Promise<string | null> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    if (!(await tx.trip.findFirst({ where: { id: tripId, coupleSpaceId }, select: { id: true } }))) return null;
    const place = await tx.place.upsert({
      where: { id: newId ?? "", tripId },
      create: { ...input, id: newId, tripId },
      update: {},
      select: { id: true },
    });
    return place.id;
  });
}

/** Returns the trip id (for redirects), or null if not found in this couple space. `was` is what the form held when
 *  it was opened: only what differs from it is written, so that the other person's changes stay. */
export async function updatePlaceFor(
  db: Db,
  coupleSpaceId: string,
  id: string,
  input: PlaceInput,
  was?: PlaceInput,
): Promise<string | null> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const place = await tx.place.findFirst({ where: { id, trip: { coupleSpaceId } }, select: { tripId: true } });
    if (!place) return null;
    await tx.place.update({ where: { id }, data: onlyChanges(input, was, ["latitude", "longitude"]) });
    return place.tripId;
  });
}

/** Returns the trip id (for redirects), or null if not found in this couple space. */
export async function deletePlaceFor(db: Db, actor: Actor, id: string): Promise<string | null> {
  const { coupleSpaceId } = actor;
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const place = await tx.place.findFirst({ where: { id, trip: { coupleSpaceId } }, select: { tripId: true } });
    if (!place) return null;
    await tx.place.delete({ where: { id } });
    await recordAudit(tx, { ...actor, action: "place.delete", resource: { type: "place", id } });
    return place.tripId;
  });
}
