import "server-only";
import { cache } from "react";
import { requireMember } from "@/features/auth/dal";
import { db } from "@/lib/db";
import { getTripBookFor } from "./core";
import type { TripBook } from "./types";

/** Returns null if the trip is missing OR belongs to another couple. Asked once per request. */
export const getTripBook = cache(async (tripId: string): Promise<TripBook | null> => {
  const { coupleSpaceId } = await requireMember();
  return getTripBookFor(db, coupleSpaceId, tripId);
});
