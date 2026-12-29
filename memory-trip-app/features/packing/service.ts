import "server-only";
import { requireMember } from "@/features/auth/dal";
import { db } from "@/lib/db";
import { getPackingListFor } from "./core";
import type { PackingListDTO } from "./types";

/** Returns null if the trip is missing OR belongs to another couple. Pages should call notFound(). */
export async function getPackingList(tripId: string): Promise<PackingListDTO | null> {
  const { coupleSpaceId } = await requireMember();
  return getPackingListFor(db, coupleSpaceId, tripId);
}
