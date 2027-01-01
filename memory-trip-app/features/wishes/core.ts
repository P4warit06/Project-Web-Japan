// Wish data logic (see places/core.ts for the design notes).
import type { Prisma } from "@/app/generated/prisma/client";
import type { Db } from "@/lib/db-client";
import { holdBook } from "@/lib/db-lock";
import type { Actor } from "@/features/audit/core";
import type { Person } from "@/features/auth/types";
import { onlyChanges } from "@/features/common/form-values";
import { detailsSelect, type PlaceInput } from "@/features/places/core";
import type { PlaceDetails } from "@/features/places/types";
import { sharedFirst } from "./order";
import { MAX_WISHES, type WishDTO, type WishName, type WishProblem } from "./types";

type Tx = Prisma.TransactionClient;

const person = { select: { id: true, displayName: true } } as const;

export const wishSelect = {
  ...detailsSelect,
  addedBy: person,
  hearts: { select: { user: person }, orderBy: { userId: "asc" } },
} as const;

export const newestWishFirst = [{ createdAt: "desc" }, { id: "desc" }] satisfies Prisma.WishOrderByWithRelationInput[];

type PersonRow = { id: string; displayName: string };
type WishRow = PlaceDetails & { addedBy: PersonRow | null; hearts: { user: PersonRow }[] };

const toPerson = ({ id, displayName }: PersonRow): Person => ({ id, name: displayName });

export const toWishDTO = ({ addedBy, hearts, ...details }: WishRow): WishDTO => ({
  ...details,
  addedBy: addedBy && toPerson(addedBy),
  hearts: hearts.map(({ user }) => toPerson(user)),
});

/** All of them: first what both want, then the newest. */
export async function listWishesFor(db: Db, coupleSpaceId: string): Promise<WishDTO[]> {
  const rows = await db.wish.findMany({ where: { coupleSpaceId }, select: wishSelect, orderBy: newestWishFirst, take: MAX_WISHES });
  return sharedFirst(rows.map(toWishDTO));
}

export async function getWishFor(db: Db, coupleSpaceId: string, id: string): Promise<WishDTO | null> {
  const row = await db.wish.findFirst({ where: { id, coupleSpaceId }, select: wishSelect });
  return row && toWishDTO(row);
}

/** For a list to choose from, by name. */
export async function listWishNamesFor(db: Db, coupleSpaceId: string): Promise<WishName[]> {
  return db.wish.findMany({
    where: { coupleSpaceId },
    select: { id: true, name: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: MAX_WISHES,
  });
}

export const countWishesFor = (db: Db, coupleSpaceId: string): Promise<number> => db.wish.count({ where: { coupleSpaceId } });

const hasWish = async (tx: Tx, coupleSpaceId: string, id: string): Promise<boolean> =>
  Boolean(await tx.wish.findFirst({ where: { id, coupleSpaceId }, select: { id: true } }));

/** Returns null when it is saved. Whoever writes a wish down wants to go there, so their heart is on it from the
 *  start. `newId`: see `createPlaceFor`. */
export async function createWishFor(
  db: Db,
  { coupleSpaceId, userId }: Actor,
  input: PlaceInput,
  newId?: string,
): Promise<WishProblem | null> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    // Sent a second time, and the other person has already taken it into a trip: then it has to stay there.
    if (newId && (await tx.place.findFirst({ where: { id: newId, trip: { coupleSpaceId } }, select: { id: true } }))) return null;
    if ((await tx.wish.count({ where: { coupleSpaceId, id: { not: newId } } })) >= MAX_WISHES) return "wishes.full";
    await tx.wish.upsert({
      where: { id: newId ?? "", coupleSpaceId },
      create: { ...input, id: newId, coupleSpaceId, addedById: userId, hearts: { create: { userId } } },
      update: {},
      select: { id: true },
    });
    return null;
  });
}

/** Returns null when it is saved. `was`: see `updatePlaceFor`. */
export async function updateWishFor(
  db: Db,
  coupleSpaceId: string,
  id: string,
  input: PlaceInput,
  was?: PlaceInput,
): Promise<WishProblem | null> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    if (!(await hasWish(tx, coupleSpaceId, id))) return "wishes.gone";
    await tx.wish.update({ where: { id }, data: onlyChanges(input, was, ["latitude", "longitude"]), select: { id: true } });
    return null;
  });
}

/** One's own heart: nobody can give or take one for somebody else. Returns null when it is as it should be. */
export async function setWishHeartFor(
  db: Db,
  { coupleSpaceId, userId }: Actor,
  wishId: string,
  on: boolean,
): Promise<WishProblem | null> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    if (!(await hasWish(tx, coupleSpaceId, wishId))) return "wishes.gone";
    const mine = { wishId, userId };
    if (on) await tx.wishHeart.upsert({ where: { wishId_userId: mine }, create: mine, update: {} });
    else await tx.wishHeart.deleteMany({ where: mine });
    return null;
  });
}

/** Makes a wish a place of a trip of the same book, in a transaction that holds the book and has checked the trip.
 *  The place keeps the id of the wish. So whoever takes it again, because an answer got lost or because both tapped at
 *  once, finds it in the trip, and there is never a second one. False if there is no such wish (any more). */
export async function takeWish(tx: Tx, coupleSpaceId: string, id: string, tripId: string): Promise<boolean> {
  const wish = await tx.wish.findFirst({ where: { id, coupleSpaceId }, select: detailsSelect });
  if (!wish) return false;
  await tx.place.create({ data: { ...wish, tripId }, select: { id: true } });
  await tx.wish.delete({ where: { id }, select: { id: true } });
  return true;
}

/** Returns null when the wish is a place of this trip, also if it was one already. */
export async function takeWishFor(db: Db, coupleSpaceId: string, id: string, tripId: string): Promise<WishProblem | null> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    if (!(await tx.trip.findFirst({ where: { id: tripId, coupleSpaceId }, select: { id: true } }))) return "wishes.noTrip";
    if (await takeWish(tx, coupleSpaceId, id, tripId)) return null;
    return (await tx.place.findFirst({ where: { id, tripId }, select: { id: true } })) ? null : "wishes.gone";
  });
}

/** If it is no longer there, there is nothing to do. */
export async function deleteWishFor(db: Db, coupleSpaceId: string, id: string): Promise<void> {
  await db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    await tx.wish.deleteMany({ where: { id, coupleSpaceId } });
  });
}
