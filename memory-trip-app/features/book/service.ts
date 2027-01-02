import "server-only";
import { cache } from "react";
import { requireMember } from "@/features/auth/dal";
import type { Hearts } from "@/features/media/types";
import { db } from "@/lib/db";
import { getTripBookFor } from "./core";
import type { TripBook } from "./types";

/** Returns null if the trip is missing OR belongs to another couple. Asked once per request. */
export const getTripBook = cache(async (tripId: string, hearts?: Hearts): Promise<TripBook | null> => {
  const { id: userId, coupleSpaceId } = await requireMember();
  return getTripBookFor(db, { coupleSpaceId, userId }, tripId, hearts);
});
