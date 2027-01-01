import "server-only";
import { after } from "next/server";
import { requireMember } from "@/features/auth/dal";
import type { Page } from "@/features/common/types";
import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { getMediaFor, listMediaFor } from "./core";
import { deleteMarkedFiles } from "./files";
import { getTidyFor } from "./tidy";
import type { MediaWithTrip, StillToTidy, TidyDTO } from "./types";

/** Those without a date first, then the newest day first. Optional tripId filter. Scoped to the logged-in couple automatically. */
export async function listMedia(opts?: { tripId?: string; cursor?: string }): Promise<Page<MediaWithTrip>> {
  const { coupleSpaceId } = await requireMember();
  return listMediaFor(db, coupleSpaceId, opts);
}

/** Null if missing OR owned by another couple. Pages should call notFound(). */
export async function getMedia(id: string): Promise<MediaWithTrip | null> {
  const { coupleSpaceId } = await requireMember();
  return getMediaFor(db, coupleSpaceId, id);
}

/** The photos of a trip, to tidy them. Empty if the trip is not in this book. */
export async function getTidy(tripId: string, opts?: { only?: StillToTidy; cursor?: string }): Promise<TidyDTO> {
  const { coupleSpaceId } = await requireMember();
  return getTidyFor(db, coupleSpaceId, tripId, opts);
}

/** Call it after every deletion of photos. It runs once the answer is sent, so that nobody waits for
 *  the storage, and also tries again what failed earlier. */
export function deleteMarkedFilesLater(): void {
  after(async () => {
    const { failed } = await deleteMarkedFiles(db, getStorage());
    if (failed) console.error(`media: ${failed} stored file(s) could not be deleted yet, they stay marked`);
  });
}
