import "server-only";
import { cookies } from "next/headers";
import { requireMember } from "@/features/auth/dal";
import type { Actor } from "@/features/audit/core";
import { db } from "@/lib/db";
import { getBookStateFor, getPhotoTotalsFor, wasDeclinedFor } from "./core";
import { BORDERS_COOKIE, partBordersFor, readBorders } from "./export-parts";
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

/** The moments at which a new part of the download begins. Empty if one part is enough. The same as before
 *  for somebody who has downloaded a part today. */
export async function getPartBorders(): Promise<number[]> {
  const { coupleSpaceId } = await currentActor();
  const kept = readBorders((await cookies()).get(BORDERS_COOKIE)?.value);
  return kept?.length ? kept : partBordersFor(db, coupleSpaceId);
}
