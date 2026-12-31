// Reads a trip for its book (see places/core.ts for the design notes).
import type { Db } from "@/lib/db-client";
import { mediaSelect, oldestPhotoFirst, toMediaDTO } from "@/features/media/mapper";
import { toVoices, voicesSelect } from "@/features/memories/core";
import { placeSelect, toPlaceDTO } from "@/features/places/core";
import { dateOnly } from "@/features/trips/core";
import { toBook } from "./layout";
import { MAX_BOOK_MEMORIES, MAX_BOOK_PHOTOS, type TripBook } from "./types";

const oldestFirst = [{ createdAt: "asc" }, { id: "asc" }] as const;

export async function getTripBookFor(db: Db, coupleSpaceId: string, tripId: string): Promise<TripBook | null> {
  const trip = await db.trip.findFirst({
    where: { id: tripId, coupleSpaceId },
    select: {
      id: true,
      title: true,
      description: true,
      startDate: true,
      endDate: true,
      cover: { select: mediaSelect },
      coupleSpace: { select: { members: { select: { user: { select: { displayName: true } } }, orderBy: { role: "asc" } } } },
      places: { select: placeSelect, orderBy: [...oldestFirst] },
      memories: {
        select: { id: true, title: true, content: true, happenedAt: true, ...voicesSelect },
        orderBy: [{ happenedAt: "asc" }, { id: "asc" }],
        take: MAX_BOOK_MEMORIES,
      },
      // Those of a memory first: if there are too many, the book does without some of the others.
      media: { select: mediaSelect, orderBy: [{ memoryEntryId: { sort: "asc", nulls: "last" } }, ...oldestPhotoFirst], take: MAX_BOOK_PHOTOS },
      _count: { select: { memories: true, media: true } },
    },
  });
  return (
    trip &&
    toBook({
      ...trip,
      startDate: dateOnly(trip.startDate),
      endDate: dateOnly(trip.endDate),
      people: trip.coupleSpace.members.map((m) => m.user.displayName),
      cover: trip.cover && toMediaDTO(trip.cover),
      places: trip.places.map(toPlaceDTO),
      memories: trip.memories.map((m) => ({ ...m, ...toVoices(m), happenedAt: m.happenedAt.toISOString() })),
      media: trip.media.map(toMediaDTO),
      counts: { memories: trip._count.memories, photos: trip._count.media },
    })
  );
}
