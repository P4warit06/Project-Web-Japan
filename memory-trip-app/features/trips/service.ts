import "server-only";
import { cache } from "react";
import { requireMember } from "@/features/auth/dal";
import type { Page } from "@/features/common/types";
import { db } from "@/lib/db";
import { getTripFor, getTripHeadFor, listTripsFor } from "./core";
import type { TripDetail, TripHead, TripSummary } from "./types";

/** Newest start date first. Scoped to the logged-in couple automatically. */
export async function listTrips(cursor?: string): Promise<Page<TripSummary>> {
  const { coupleSpaceId } = await requireMember();
  return listTripsFor(db, coupleSpaceId, cursor);
}

/** For a form in which a trip is chosen: the latest ones, and `wanted` too if it lies further back. */
export async function listTripChoices(wanted?: string): Promise<TripHead[]> {
  const [{ items }, extra] = await Promise.all([listTrips(), wanted ? getTripHead(wanted) : null]);
  return extra && !items.some(({ id }) => id === extra.id) ? [extra, ...items] : items;
}

/** Returns null if missing OR belongs to another couple. Pages should call notFound(). */
export async function getTrip(tripId: string): Promise<TripDetail | null> {
  const { coupleSpaceId } = await requireMember();
  return getTripFor(db, coupleSpaceId, tripId);
}

/** Title and dates only. The same rules as getTrip, and one query however often a request asks. */
export const getTripHead = cache(async (tripId: string): Promise<TripHead | null> => {
  const { coupleSpaceId } = await requireMember();
  return getTripHeadFor(db, coupleSpaceId, tripId);
});
