import type { Prisma } from "@/app/generated/prisma/client";
import { fullUrl, thumbUrl } from "./urls";
import type { Hearts, MediaDTO } from "./types";

export const mediaSelect = {
  id: true,
  tripId: true,
  memoryEntryId: true,
  width: true,
  height: true,
  takenAt: true,
  createdAt: true,
} as const;

/** The order in which they were taken; those without a date come last. */
export const oldestPhotoFirst = [{ takenAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }, { id: "asc" }] satisfies Prisma.MediaAssetOrderByWithRelationInput[];
/** The same from the other end, so those without a date come first. */
export const newestPhotoFirst = [{ takenAt: { sort: "desc", nulls: "first" } }, { createdAt: "desc" }, { id: "desc" }] satisfies Prisma.MediaAssetOrderByWithRelationInput[];

/** For `where`: only photos with these hearts. In a book the only other hearts are those of the partner, because they
 *  leave together with the person who gave them. */
export function withHearts(hearts: Hearts, userId: string): Prisma.MediaAssetWhereInput {
  const mine = { hearts: { some: { userId } } };
  const partners = { hearts: { some: { userId: { not: userId } } } };
  return { mine, any: { hearts: { some: {} } }, both: { AND: [mine, partners] } }[hearts];
}

type MediaRow = {
  id: string;
  tripId: string;
  memoryEntryId: string | null;
  width: number;
  height: number;
  takenAt: Date | null;
  createdAt: Date;
};

export function toMediaDTO(m: MediaRow): MediaDTO {
  return {
    id: m.id,
    tripId: m.tripId,
    memoryId: m.memoryEntryId,
    width: m.width,
    height: m.height,
    takenAt: m.takenAt?.toISOString() ?? null,
    createdAt: m.createdAt.toISOString(),
    thumbUrl: thumbUrl(m.id),
    fullUrl: fullUrl(m.id),
  };
}
