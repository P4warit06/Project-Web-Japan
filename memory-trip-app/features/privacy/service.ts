import "server-only";
import { requireMember } from "@/features/auth/dal";
import type { Actor } from "@/features/audit/core";
import { db } from "@/lib/db";
import { getBookStateFor, getPhotoTotalsFor } from "./core";
import type { BookState, PhotoTotals } from "./types";

/** The signed-in person and their book. */
export async function currentActor(): Promise<Actor> {
  const { id: userId, coupleSpaceId } = await requireMember();
  return { coupleSpaceId, userId };
}

export async function getBookState(): Promise<BookState> {
  return getBookStateFor(db, await currentActor());
}

export async function getPhotoTotals(): Promise<PhotoTotals> {
  return getPhotoTotalsFor(db, await currentActor());
}
