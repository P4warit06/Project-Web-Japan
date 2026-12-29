import "server-only";
import { requireMember } from "@/features/auth/dal";
import type { PlaceDTO } from "@/features/places/types";
import { db } from "@/lib/db";
import { getPlanFor } from "./core";
import type { PlanItemDTO } from "./types";

/** Returns null if the trip is missing OR belongs to another couple. Pages should call notFound(). */
export async function getPlan(tripId: string): Promise<{ items: PlanItemDTO[]; places: PlaceDTO[] } | null> {
  const { coupleSpaceId } = await requireMember();
  return getPlanFor(db, coupleSpaceId, tripId);
}
