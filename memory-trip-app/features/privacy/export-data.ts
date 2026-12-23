// What a person can take along: everything that belongs to both, and what belongs to them alone.
// The partner's chat and chatbot permissions are never read here, and nothing says that they exist.
import type { Actor } from "@/features/audit/core";
import type { Db } from "@/lib/db-client";
import { numberedName } from "./file-names";

/** One download may take 5 minutes (app/api/export/route.ts). 500 photos are about 250 MB, which
 *  needs a connection of 7 Mbit/s. A bigger book comes in several parts. */
export const PHOTOS_PER_PART = 500;
export const partsFor = (photoCount: number) => Math.max(1, Math.ceil(photoCount / PHOTOS_PER_PART));

export type ExportedBook = Awaited<ReturnType<typeof readBookFor>>;

/** Reads the rows of all tables at one moment, and gives every photo its name in the ZIP. */
export async function readBookFor(db: Db, { coupleSpaceId, userId }: Actor) {
  const oldestFirst = [{ createdAt: "asc" as const }, { id: "asc" as const }];
  const [book, tripRows, photoRows, chat, allowed] = await db.$transaction(
    [
      db.coupleSpace.findUniqueOrThrow({
        where: { id: coupleSpaceId },
        select: { name: true, members: { orderBy: { role: "asc" }, select: { user: { select: { id: true, displayName: true } } } } },
      }),
      db.trip.findMany({
        where: { coupleSpaceId },
        orderBy: [{ startDate: { sort: "asc", nulls: "last" } }, ...oldestFirst],
        select: {
          id: true, title: true, description: true, startDate: true, endDate: true,
          places: { orderBy: oldestFirst, select: { name: true, address: true, note: true, latitude: true, longitude: true } },
          memories: {
            orderBy: [{ happenedAt: "asc" }, { id: "asc" }],
            select: { id: true, title: true, content: true, happenedAt: true, mood: true, tags: { select: { name: true }, orderBy: { name: "asc" } } },
          },
        },
      }),
      db.mediaAsset.findMany({
        where: { coupleSpaceId },
        orderBy: oldestFirst,
        select: { tripId: true, memoryEntryId: true, storageKey: true, createdAt: true, width: true, height: true },
      }),
      db.chatSession.findUnique({
        where: { coupleSpaceId_userId: { coupleSpaceId, userId } },
        select: { memoryEnabled: true, messages: { orderBy: { seq: "asc" }, select: { role: true, content: true, createdAt: true } } },
      }),
      db.aiMemory.findMany({
        where: { userId, memory: { trip: { coupleSpaceId } } },
        select: { memory: { select: { title: true, trip: { select: { title: true } } } } },
      }),
    ],
    { isolationLevel: "RepeatableRead" },
  );

  const photosByTrip = Map.groupBy(photoRows, (photo) => photo.tripId);
  const trips = tripRows.map((trip, i) => {
    const folder = `photos/${numberedName(i + 1, 2, trip.title)}`;
    const titles = new Map(trip.memories.map((memory) => [memory.id, memory.title]));
    const photos = (photosByTrip.get(trip.id) ?? []).map((photo, n) => ({
      ...photo,
      file: `${folder}/${numberedName(n + 1, 3, titles.get(photo.memoryEntryId ?? ""))}.webp`,
    }));
    const memories = trip.memories.map((memory) => ({
      ...memory,
      photoFiles: photos.filter((photo) => photo.memoryEntryId === memory.id).map((photo) => photo.file),
    }));
    return { ...trip, memories, photos };
  });

  const people = book.members.map((member) => member.user);
  return {
    name: book.name,
    people: people.map((person) => person.displayName),
    me: people.find((person) => person.id === userId)?.displayName ?? "",
    trips,
    photos: trips.flatMap((trip) => trip.photos),
    chat: chat?.messages ?? [],
    chatbot: {
      mayUseMemories: chat?.memoryEnabled ?? true, // the default in schema.prisma
      memories: allowed.map(({ memory }) => ({ trip: memory.trip.title, title: memory.title })),
    },
  };
}
