// What a person can take along: everything that belongs to both, and what belongs to them alone.
// The partner's chat and chatbot permissions are never read here, and nothing says that they exist.
import { recordAudit, type Actor } from "@/features/audit/core";
import type { Db } from "@/lib/db-client";
import { numberedName } from "./file-names";

/** One download may take 5 minutes (see app/api/export/route.ts). 500 photos are about 250 MB, which
 *  works from 7 Mbit/s up. A bigger book comes in several parts. */
export const PHOTOS_PER_PART = 500;
export const partsFor = (photoCount: number) => Math.max(1, Math.ceil(photoCount / PHOTOS_PER_PART));

export type ExportedBook = Awaited<ReturnType<typeof readBookFor>>;
export type ExportedPhoto = ExportedBook["photos"][number];

/** Reads all rows, one query per table, and gives every photo its name in the ZIP. */
export async function readBookFor(db: Db, { coupleSpaceId, userId }: Actor) {
  const [book, tripRows, photoRows, chat, allowed] = await db.$transaction(
    [
      db.coupleSpace.findUniqueOrThrow({
        where: { id: coupleSpaceId },
        select: { name: true, members: { orderBy: { role: "asc" }, select: { user: { select: { id: true, displayName: true } } } } },
      }),
      db.trip.findMany({ where: { coupleSpaceId }, orderBy: tripOrder, select: tripSelect }),
      db.mediaAsset.findMany({ where: { coupleSpaceId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: photoSelect }),
      db.chatSession.findUnique({ where: { coupleSpaceId_userId: { coupleSpaceId, userId } }, select: chatSelect }),
      db.aiMemory.findMany({ where: { userId }, select: { memory: { select: { title: true, trip: { select: { title: true } } } } } }),
    ],
    { isolationLevel: "RepeatableRead" }, // all five see the book at the same moment
  );

  const photosOf = Map.groupBy(photoRows, (photo) => photo.tripId);
  const trips = tripRows.map(({ id, memories, ...trip }, index) => {
    const folder = `photos/${numberedName(index + 1, 2, trip.title)}`;
    const titles = new Map(memories.map((memory) => [memory.id, memory.title]));
    const photos = (photosOf.get(id) ?? []).map((photo, i) => ({
      ...photo,
      file: `${folder}/${numberedName(i + 1, 3, titles.get(photo.memoryEntryId ?? ""))}.webp`,
    }));
    return {
      ...trip,
      memories: memories.map(({ id: memoryId, tags, ...memory }) => ({
        ...memory,
        tags: tags.map((tag) => tag.name),
        photos: photos.filter((photo) => photo.memoryEntryId === memoryId).map((photo) => photo.file),
      })),
      photos,
    };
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
