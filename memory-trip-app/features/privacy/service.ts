import "server-only";
import { requireMember } from "@/features/auth/dal";
import type { Actor } from "@/features/audit/core";
import { db } from "@/lib/db";
import { getBookStateFor, getPhotoTotalsFor, wasDeclinedFor } from "./core";
import { partBordersFor } from "./export-parts";
import type { BookState, PhotoTotals } from "./types";

/** The signed-in person and their book. */
export async function currentActor(): Promise<Actor> {
  const { id: userId, coupleSpaceId } = await requireMember();
  return { coupleSpaceId, userId };
}

export async function getBookState(): Promise<BookState> {
  return getBookStateFor(db, await currentActor());
}

/** Has the partner lately answered "keep the book" to this person's request? */
export async function wasDeclined(): Promise<boolean> {
  return wasDeclinedFor(db, await currentActor());
}

export async function getPhotoTotals(): Promise<PhotoTotals> {
  return getPhotoTotalsFor(db, await currentActor());
}

/** The moments at which a new part of the download begins. Empty if one part is enough. */
export async function getPartBorders(): Promise<number[]> {
  return partBordersFor(db, (await currentActor()).coupleSpaceId);
}
