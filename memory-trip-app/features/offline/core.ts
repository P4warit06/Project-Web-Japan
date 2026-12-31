// Reads what goes into the saved copy of a trip (see places/core.ts for the design notes).
import type { Db } from "@/lib/db-client";
import { getPackingListFor } from "@/features/packing/core";
import type { PackingListDTO } from "@/features/packing/types";
import { getPlanFor } from "@/features/plan/core";
import type { PlanItemDTO } from "@/features/plan/types";
import { getTripFor } from "@/features/trips/core";
import type { TripDetail } from "@/features/trips/types";

/** Where the small file of a photo lies. */
export type PhotoFile = { thumbnailKey: string; mimeType: string };

export type TripToSave = {
  trip: TripDetail;
  plan: PlanItemDTO[];
  packing: PackingListDTO;
  /** Of all photos of the trip, by id. */
  files: Map<string, PhotoFile>;
};

/** Null if the trip is not in this couple space. */
export async function readTripToSaveFor(db: Db, coupleSpaceId: string, tripId: string): Promise<TripToSave | null> {
  const [trip, plan, packing, files] = await Promise.all([
    getTripFor(db, coupleSpaceId, tripId),
    getPlanFor(db, coupleSpaceId, tripId),
    getPackingListFor(db, coupleSpaceId, tripId),
    db.mediaAsset.findMany({ where: { coupleSpaceId, tripId }, select: { id: true, thumbnailKey: true, mimeType: true } }),
  ]);
  if (!trip || !plan || !packing) return null;
  return { trip, plan: plan.items, packing, files: new Map(files.map(({ id, ...file }) => [id, file])) };
}
