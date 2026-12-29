// Packing list data logic (see places/core.ts for the design notes).
import type { Prisma } from "@/app/generated/prisma/client";
import type { Db } from "@/lib/db-client";
import { holdBook } from "@/lib/db-lock";
import { onlyChanges } from "@/features/common/form-values";
import { MAX_PACKING_ITEMS, type PackingListDTO, type PackingProblem } from "./types";

type Tx = Prisma.TransactionClient;

const itemSelect = { id: true, tripId: true, name: true, carrierId: true, packed: true } as const;

/** Null if the trip is not in this couple space. */
export async function getPackingListFor(db: Db, coupleSpaceId: string, tripId: string): Promise<PackingListDTO | null> {
  const [trip, members] = await Promise.all([
    db.trip.findFirst({
      where: { id: tripId, coupleSpaceId },
      select: { packing: { select: itemSelect, orderBy: [{ createdAt: "asc" }, { id: "asc" }] } },
    }),
    db.coupleMember.findMany({
      where: { coupleSpaceId },
      orderBy: { role: "asc" },
      select: { user: { select: { id: true, displayName: true } } },
    }),
  ]);
  return trip && { items: trip.packing, people: members.map(({ user }) => ({ id: user.id, name: user.displayName })) };
}

/** `newId`: see `createPlaceFor`. */
export async function addPackingItemsFor(
  db: Db,
  coupleSpaceId: string,
  { tripId, names, carrierId, newId }: { tripId: string; names: string[]; carrierId: string | null; newId?: string },
): Promise<"added" | PackingProblem> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId); // also: two people adding at once cannot both take the last place
    if (newId && (await tx.packingItem.count({ where: { id: `${newId}-0`, trip: { coupleSpaceId } } })) > 0) return "added";
    const count = await countItems(tx, coupleSpaceId, tripId);
    if (count === null) return "notFound";
    if (!(await isInBook(tx, coupleSpaceId, carrierId))) return "noPerson";
    if (count + names.length > MAX_PACKING_ITEMS) return "full";
    await writeDown(tx, tripId, names, carrierId, newId);
    return "added";
  });
}

/** Only fills an empty list. If both tap at once, the second one finds the list filled already. */
export async function addStarterListFor(
  db: Db,
  coupleSpaceId: string,
  tripId: string,
  names: string[],
): Promise<"added" | "notEmpty" | "notFound"> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const count = await countItems(tx, coupleSpaceId, tripId);
    if (count === null) return "notFound";
    if (count > 0) return "notEmpty";
    await writeDown(tx, tripId, names, null);
    return "added";
  });
}

/** Touches this one line and nothing else in it, so both can tick off at the same moment. False if it is not
 *  in this couple space. */
export async function setPackedFor(db: Db, coupleSpaceId: string, id: string, packed: boolean): Promise<boolean> {
  const { count } = await db.packingItem.updateMany({ where: { id, trip: { coupleSpaceId } }, data: { packed } });
  return count > 0;
}

type LineInput = { name: string; carrierId: string | null };

/** `was`: see `updatePlaceFor`. */
export async function updatePackingItemFor(
  db: Db,
  coupleSpaceId: string,
  id: string,
  input: LineInput,
  was?: LineInput,
): Promise<"saved" | Exclude<PackingProblem, "full">> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    if (!(await tx.packingItem.findFirst({ where: { id, trip: { coupleSpaceId } }, select: { id: true } }))) return "notFound";
    const changes = onlyChanges(input, was);
    if (changes.carrierId && !(await isInBook(tx, coupleSpaceId, changes.carrierId))) return "noPerson";
    await tx.packingItem.update({ where: { id }, data: changes, select: { id: true } });
    return "saved";
  });
}

/** False if the line is not in this couple space. */
export async function deletePackingItemFor(db: Db, coupleSpaceId: string, id: string): Promise<boolean> {
  const { count } = await db.packingItem.deleteMany({ where: { id, trip: { coupleSpaceId } } });
  return count > 0;
}

/** How many lines the trip has, or null if it is not in this couple space. */
async function countItems(tx: Tx, coupleSpaceId: string, tripId: string): Promise<number | null> {
  const trip = await tx.trip.findFirst({
    where: { id: tripId, coupleSpaceId },
    select: { _count: { select: { packing: true } } },
  });
  return trip && trip._count.packing;
}

/** Null means both, so there is nobody to look for. */
async function isInBook(tx: Tx, coupleSpaceId: string, userId: string | null): Promise<boolean> {
  return userId === null || (await tx.coupleMember.count({ where: { coupleSpaceId, userId } })) > 0;
}

/** Rows made at once would share their time, and the list is sorted by it: each gets its own millisecond. */
async function writeDown(tx: Tx, tripId: string, names: string[], carrierId: string | null, newId?: string): Promise<void> {
  const now = Date.now();
  await tx.packingItem.createMany({
    data: names.map((name, i) => ({ id: newId && `${newId}-${i}`, tripId, name, carrierId, createdAt: new Date(now + i) })),
  });
}
