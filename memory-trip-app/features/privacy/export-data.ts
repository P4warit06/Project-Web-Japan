// What a person can take along: everything that belongs to both, and what belongs to them alone.
// The partner's chat and chatbot permissions are never read here, and nothing says that they exist. The same goes for
// a letter that waits for this person: it is not theirs yet.
import type { Actor } from "@/features/audit/core";
import type { Person } from "@/features/auth/types";
import { bookingSelect, ticketSelect, toBookingDTO } from "@/features/bookings/core";
import { inOrder } from "@/features/bookings/days";
import { letterSelect, readableBy, toLetterDTO } from "@/features/letters/core";
import { toVoices, voicesSelect } from "@/features/memories/core";
import { toWishDTO, wishSelect } from "@/features/wishes/core";
import type { Db } from "@/lib/db-client";
import { safeName } from "./file-names";

export type ExportedBook = Awaited<ReturnType<typeof readBookFor>>;

/** Reads the rows of all tables at one moment, and gives every picture its name in the ZIP.
 *
 *  People unpack all parts of a large book into one folder, and between two parts somebody may
 *  change the book. So the names are made of what does not change: the moment a photo was added, and
 *  the order in which the trips were made. A new title gives a second copy, never a lost photo. */
export async function readBookFor(db: Db, { coupleSpaceId, userId }: Actor) {
  const oldestFirst = [{ createdAt: "asc" as const }, { id: "asc" as const }];
  const person = { select: { id: true, displayName: true } } as const;
  const [book, tripRows, photoRows, wishRows, letterRows, chat, allowed] = await db.$transaction(
    [
      db.coupleSpace.findUniqueOrThrow({
        where: { id: coupleSpaceId },
        select: { name: true, members: { orderBy: { role: "asc" }, select: { user: { select: { id: true, displayName: true } } } } },
      }),
      db.trip.findMany({
        where: { coupleSpaceId },
        orderBy: [{ startDate: { sort: "asc", nulls: "last" } }, ...oldestFirst],
        select: {
          id: true, title: true, description: true, startDate: true, endDate: true, createdAt: true, satangPer100Yen: true,
          places: { orderBy: oldestFirst, select: { name: true, address: true, note: true, latitude: true, longitude: true } },
          plan: {
            orderBy: [{ day: { sort: "asc", nulls: "last" } }, { startsAt: { sort: "asc", nulls: "last" } }, ...oldestFirst],
            select: { day: true, startsAt: true, title: true, note: true, place: { select: { name: true } } },
          },
          bookings: {
            orderBy: oldestFirst,
            select: { ...bookingSelect, tickets: { orderBy: oldestFirst, select: { ...ticketSelect, storageKey: true, createdAt: true } } },
          },
          packing: { orderBy: oldestFirst, select: { name: true, packed: true, carrier: { select: { displayName: true } } } },
          budget: {
            orderBy: oldestFirst,
            select: { name: true, category: true, currency: true, planned: true, spent: true, paidBy: person, paidFor: person },
          },
          paybacks: { orderBy: oldestFirst, select: { from: person, currency: true, amount: true } },
          memories: {
            orderBy: [{ happenedAt: "asc" }, { id: "asc" }],
            select: { id: true, title: true, content: true, happenedAt: true, mood: true, tags: { select: { name: true }, orderBy: { name: "asc" } }, ...voicesSelect },
          },
        },
      }),
      db.mediaAsset.findMany({
        where: { coupleSpaceId },
        orderBy: oldestFirst,
        select: { seq: true, tripId: true, memoryEntryId: true, storageKey: true, takenAt: true, createdAt: true, width: true, height: true },
      }),
      db.wish.findMany({ where: { coupleSpaceId }, orderBy: oldestFirst, select: wishSelect }),
      db.letter.findMany({ where: { coupleSpaceId, ...readableBy(userId) }, orderBy: [{ opensOn: "asc" }, { id: "asc" }], select: letterSelect }),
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

  const people = book.members.map((member) => member.user);
  const photosByTrip = Map.groupBy(photoRows, (photo) => photo.tripId);
  const oldestTripFirst = tripRows.toSorted((a, b) => +a.createdAt - +b.createdAt || (a.id < b.id ? -1 : 1));
  const trips = tripRows.map((trip) => {
    const number = String(oldestTripFirst.indexOf(trip) + 1).padStart(2, "0");
    const folder = safeName(number, trip.title);
    const titles = new Map(trip.memories.map((memory) => [memory.id, memory.title]));
    const rows = photosByTrip.get(trip.id) ?? [];
    const photos = rows.map((photo, i) => ({
      ...photo,
      file: `photos/${folder}/${safeName(momentAdded(rows, i), titles.get(photo.memoryEntryId ?? ""))}.webp`,
    }));
    const ticketRows = trip.bookings
      .flatMap(({ id, title, tickets }) => tickets.map((ticket) => ({ ...ticket, bookingId: id, title })))
      .sort((a, b) => +a.createdAt - +b.createdAt)
      .map((ticket, i) => ({ ...ticket, seq: i + 1 }));
    const tickets = ticketRows.map((ticket, i) => ({ ...ticket, file: `tickets/${folder}/${safeName(momentAdded(ticketRows, i), ticket.title)}.webp` }));
    const bookings = trip.bookings
      .map(toBookingDTO)
      .sort(inOrder)
      .map((booking) => ({ ...booking, ticketFiles: tickets.filter(({ bookingId }) => bookingId === booking.id).map(({ file }) => file) }));
    const memories = trip.memories.map((memory) => ({
      ...memory,
      ...toVoices(memory),
      photoFiles: photos.filter((photo) => photo.memoryEntryId === memory.id).map((photo) => photo.file),
    }));
    const budget = trip.budget.map(({ paidBy, paidFor, ...line }) => ({ ...line, by: toPerson(paidBy), paidFor: toPerson(paidFor) }));
    const paybacks = trip.paybacks.map(({ from, ...payback }) => ({
      ...payback,
      from: from.displayName,
      to: people.find((person) => person.id !== from.id)?.displayName ?? "",
    }));
    return { ...trip, bookings, budget, paybacks, memories, photos, tickets };
  });

  return {
    name: book.name,
    people: people.map((person) => person.displayName),
    me: people.find((person) => person.id === userId)?.displayName ?? "",
    trips,
    photos: trips.flatMap((trip) => trip.photos),
    tickets: trips.flatMap((trip) => trip.tickets),
    wishes: wishRows.map(toWishDTO),
    letters: letterRows.map((row) => toLetterDTO(row, userId)),
    chat: chat?.messages ?? [],
    chatbot: {
      mayUseMemories: chat?.memoryEnabled ?? true, // the default in schema.prisma
      memories: allowed.map(({ memory }) => ({ trip: memory.trip.title, title: memory.title })),
    },
  };
}

const toPerson = (row: { id: string; displayName: string } | null): Person | null => row && { id: row.id, name: row.displayName };

/** "2026-12-23 17.13.57.123" (UTC, as in data.json). Pictures of the same millisecond also get their number. */
function momentAdded(rows: { createdAt: Date; seq: number }[], i: number): string {
  const { createdAt, seq } = rows[i];
  const moment = createdAt.toISOString().slice(0, 23).replace("T", " ").replaceAll(":", ".");
  const isShared = [rows[i - 1], rows[i + 1]].some((next) => +next?.createdAt === +createdAt);
  return isShared ? `${moment}-${seq}` : moment;
}
