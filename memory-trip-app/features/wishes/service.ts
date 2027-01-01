import "server-only";
import { requireMember } from "@/features/auth/dal";
import { db } from "@/lib/db";
import { countWishesFor, getWishFor, listWishesFor, listWishNamesFor } from "./core";
import type { WishDTO, WishName } from "./types";

/** First what both want, then the newest. Scoped to the logged-in couple automatically. */
export async function listWishes(): Promise<WishDTO[]> {
  const { coupleSpaceId } = await requireMember();
  return listWishesFor(db, coupleSpaceId);
}

/** Returns null if missing OR belongs to another couple. Pages should call notFound(). */
export async function getWish(id: string): Promise<WishDTO | null> {
  const { coupleSpaceId } = await requireMember();
  return getWishFor(db, coupleSpaceId, id);
}

/** For a list to choose from, by name. */
export async function listWishNames(): Promise<WishName[]> {
  const { coupleSpaceId } = await requireMember();
  return listWishNamesFor(db, coupleSpaceId);
}

export async function countWishes(): Promise<number> {
  const { coupleSpaceId } = await requireMember();
  return countWishesFor(db, coupleSpaceId);
}
