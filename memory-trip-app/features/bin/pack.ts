// What an entry of the bin holds: the rows of a trip, a memory or a booking just as they were, as JSON, and how they get in
// and out again. Pictures have rows of their own there (rows.ts). Call all of this in a transaction that holds the book.
import type { Prisma } from "@/app/generated/prisma/client";
import { deleteOldEntries, movePhotosBack, movePhotosIntoBin, moveTicketsBack, moveTicketsIntoBin } from "./rows";
import type { BinKind } from "./types";

type Tx = Prisma.TransactionClient;

// Everything that hangs on a memory or a trip, besides pictures. What is missing here is gone for good when somebody deletes
// a trip, so tests/bin.test.ts asks the database which tables there are. Left out on purpose: what the chatbot may use.
// That is a permission, and everybody gives it again themselves.
const WHOLE_MEMORY = { tags: { select: { id: true, name: true } }, sides: true } satisfies Prisma.MemoryEntryInclude;
const WHOLE_TRIP = {
  places: true,
  plan: true,
  packing: true,
  budget: true,
  paybacks: true,
  bookings: true,
  memories: { include: WHOLE_MEMORY },
} satisfies Prisma.TripInclude;

/** In JSON a date is a text. Prisma writes it back all the same. */
type InJson<T> = T extends Date ? string : T extends object ? { [K in keyof T]: InJson<T[K]> } : T;
type PackedMemory = InJson<Prisma.MemoryEntryGetPayload<{ include: typeof WHOLE_MEMORY }>>;
type PackedTrip = InJson<Prisma.TripGetPayload<{ include: typeof WHOLE_TRIP }>>;

type PackedBooking = InJson<Prisma.BookingGetPayload<object>>;

type Content =
  | { trip: PackedTrip }
  | { booking: PackedBooking }
  /** `photoIds`: what was in the memory. Photos stay on the trip when their memory is deleted. */
  | { memory: PackedMemory; photoIds: string[] }
  /** `coverId`: the one of them that was the cover of the trip. */
  | { coverId: string | null };

/** Nobody else writes it, but an older version of the app may have: that knew no bookings yet. */
function contentOf(packed: Prisma.JsonValue): Content {
  const content = packed as Content;
  return "trip" in content ? { trip: { ...content.trip, bookings: content.trip.bookings ?? [] } } : content;
}

type NewEntry = Omit<Prisma.BinEntryUncheckedCreateInput, "kind" | "content"> & { kind: BinKind; content: object };

/** Adds an entry, and lets the old ones go. Returns its id. */
async function addEntry(tx: Tx, entry: NewEntry): Promise<string> {
  await deleteOldEntries(tx, entry.coupleSpaceId);
  return (await tx.binEntry.create({ data: entry, select: { id: true } })).id;
}

/** Puts the trip with everything in it into the bin. Returns the id of the entry, or null if the trip is not in this book. */
export async function putTripIntoBin(tx: Tx, coupleSpaceId: string, id: string): Promise<string | null> {
  const trip = await tx.trip.findFirst({ where: { id, coupleSpaceId }, include: WHOLE_TRIP });
  if (!trip) return null;
  const { title, memories, bookings } = trip;
  const entryId = await addEntry(tx, { coupleSpaceId, kind: "trip", tripId: id, title, memories: memories.length, content: { trip } });
  await movePhotosIntoBin(tx, entryId, id);
  await moveTicketsIntoBin(tx, entryId, bookings.map((booking) => booking.id));
  await tx.trip.delete({ where: { id } }); // the rest goes with it (database cascade)
  return entryId;
}

/** Puts the memory into the bin. Its photos stay on the trip. */
export async function putMemoryIntoBin(tx: Tx, coupleSpaceId: string, id: string): Promise<{ tripId: string; entryId: string } | null> {
  const found = await tx.memoryEntry.findFirst({
    where: { id, trip: { coupleSpaceId } },
    include: { ...WHOLE_MEMORY, media: { select: { id: true } } },
  });
  if (!found) return null;
  const { media, ...memory } = found;
  // Some of its photos may be in the bin already. Whatever comes back first, they find each other again.
  const inBin = await tx.binPhoto.findMany({ where: { coupleSpaceId, memoryEntryId: id }, select: { id: true } });
  const photoIds = [...media, ...inBin].map((photo) => photo.id);
  const { tripId, title } = memory;
  const entryId = await addEntry(tx, { coupleSpaceId, kind: "memory", tripId, memoryId: id, title, content: { memory, photoIds } });
  await tx.memoryEntry.delete({ where: { id } });
  return { tripId, entryId };
}

/** Puts the booking with its pictures into the bin. */
export async function putBookingIntoBin(tx: Tx, coupleSpaceId: string, id: string): Promise<{ tripId: string; entryId: string } | null> {
  const booking = await tx.booking.findFirst({ where: { id, trip: { coupleSpaceId } } });
  if (!booking) return null;
  const { tripId, title } = booking;
  const entryId = await addEntry(tx, { coupleSpaceId, kind: "booking", tripId, bookingId: id, title, content: { booking } });
  await moveTicketsIntoBin(tx, entryId, [id]);
  await tx.booking.delete({ where: { id } });
  return { tripId, entryId };
}

/** Puts photos of one trip into the bin: one deletion, one entry. */
export async function putPhotosIntoBin(tx: Tx, coupleSpaceId: string, tripId: string, ids: string[]): Promise<string> {
  const { coverMediaId } = await tx.trip.findUniqueOrThrow({ where: { id: tripId }, select: { coverMediaId: true } });
  const coverId = ids.find((id) => id === coverMediaId) ?? null;
  const entryId = await addEntry(tx, { coupleSpaceId, kind: "photos", tripId, content: { coverId } });
  await movePhotosIntoBin(tx, entryId, tripId, ids); // the database takes the cover away (SetNull)
  return entryId;
}

/** Writes everything an entry holds back into the book. If it is no trip, its trip has to be there. */
export async function takeOut(tx: Tx, entry: { id: string; coupleSpaceId: string; tripId: string; content: Prisma.JsonValue }): Promise<void> {
  const content = contentOf(entry.content);
  if ("trip" in content) {
    const { places, plan, packing, budget, paybacks, bookings, memories, coverMediaId, ...trip } = content.trip;
    await tx.trip.create({ data: trip });
    await tx.place.createMany({ data: places });
    await tx.planItem.createMany({ data: plan });
    await tx.packingItem.createMany({ data: packing });
    await tx.budgetItem.createMany({ data: budget });
    await tx.payback.createMany({ data: paybacks });
    await tx.booking.createMany({ data: bookings });
    await moveTicketsBack(tx, entry.id);
    await writeMemories(tx, entry.coupleSpaceId, memories);
    await movePhotosBack(tx, entry.id);
    await setCover(tx, trip.id, coverMediaId, trip.updatedAt);
  } else if ("booking" in content) {
    await tx.booking.create({ data: content.booking });
    await moveTicketsBack(tx, entry.id);
  } else if ("memory" in content) {
    const { memory, photoIds } = content;
    await writeMemories(tx, entry.coupleSpaceId, [memory]);
    const itsPhotos = { where: { id: { in: photoIds }, tripId: memory.tripId, memoryEntryId: null }, data: { memoryEntryId: memory.id } };
    await tx.mediaAsset.updateMany(itsPhotos); // not those that are in another memory now
    await tx.binPhoto.updateMany(itsPhotos);
  } else {
    await movePhotosBack(tx, entry.id);
    await setCover(tx, entry.tripId, content.coverId);
  }
}

async function writeMemories(tx: Tx, coupleSpaceId: string, packed: PackedMemory[]): Promise<void> {
  const memories = packed.map(({ tags, sides, ...row }) => ({ row, tags, sides }));
  await tx.memoryEntry.createMany({ data: memories.map(({ row }) => row) });
  await tx.memorySide.createMany({ data: memories.flatMap(({ sides }) => sides) });
  // A tag that no memory used any more was deleted meanwhile.
  await tx.tag.createMany({ data: memories.flatMap(({ tags }) => tags).map((tag) => ({ ...tag, coupleSpaceId })), skipDuplicates: true });
  const links = memories.flatMap(({ row, tags }) => tags.map(({ name }) => ({ memory: row.id, name })));
  // Prisma's own table between the two: A is the memory, B the tag. In one statement, whatever the number of memories.
  // https://www.prisma.io/docs/orm/prisma-schema/data-model/relations/many-to-many-relations#conventions-for-relation-tables-in-implicit-m-n-relations
  await tx.$executeRaw`
    INSERT INTO "_MemoryEntryToTag" ("A", "B")
    SELECT link."memory", tag."id" FROM unnest(${links.map((link) => link.memory)}::text[], ${links.map((link) => link.name)}::text[]) AS link("memory", "name")
    JOIN "Tag" tag ON tag."name" = link."name" AND tag."coupleSpaceId" = ${coupleSpaceId}`;
}

/** Gives the trip its cover back if it has no other one now and the photo is there. */
async function setCover(tx: Tx, tripId: string, coverId: string | null, updatedAt?: string): Promise<void> {
  if (!coverId) return;
  await tx.trip.updateMany({
    where: { id: tripId, coverMediaId: null, media: { some: { id: coverId } } },
    data: { coverMediaId: coverId, updatedAt },
  });
}

/** Somebody leaves the book: then an entry no longer holds their name, their own side of a memory, or who paid what. */
export function withoutPerson(packed: Prisma.JsonValue, userId: string): object {
  const content = contentOf(packed);
  const memory = (it: PackedMemory): PackedMemory => ({
    ...it,
    authorId: it.authorId === userId ? null : it.authorId,
    sides: it.sides.filter((side) => side.userId !== userId),
  });
  if ("trip" in content) {
    const { trip } = content;
    return {
      trip: {
        ...trip,
        memories: trip.memories.map(memory),
        packing: trip.packing.map((line) => (line.carrierId === userId ? { ...line, carrierId: null } : line)),
        budget: trip.budget.map((line) => ({ ...line, paidById: null, paidForId: null })),
        paybacks: [],
      },
    };
  }
  return "memory" in content ? { ...content, memory: memory(content.memory) } : content;
}
