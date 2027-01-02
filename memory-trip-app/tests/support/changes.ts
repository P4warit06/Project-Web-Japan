// Everything that two people can change in a book, to do two of them at the same moment.
import { allowMemoryFor } from "@/features/ai-memory/core";
import { addBudgetItemFor, addPaybackFor, updateBudgetItemFor } from "@/features/budget/core";
import { addTicketFor, createBookingFor, deleteBookingFor, deleteTicketFor, updateBookingFor } from "@/features/bookings/core";
import { addDays } from "@/features/dashboard/days";
import { bringBackFor, deleteForGoodFor, emptyBinFor, emptyOldBins } from "@/features/bin/core";
import { createLetterFor, deleteLetterFor, openLetterFor, updateLetterFor } from "@/features/letters/core";
import { createMediaFor, deleteMediaFor, setPhotoDayFor, setPhotoHeartsFor, setTripCoverFor } from "@/features/media/core";
import { MediaError } from "@/features/media/errors";
import { deletePhotosFor, putIntoMemoryFor, writeMemoryWithFor } from "@/features/media/tidy";
import { changeSideFor, createMemoryFor, deleteMemoryFor, updateMemoryFor } from "@/features/memories/core";
import { createPlaceFor, deletePlaceFor, updatePlaceFor } from "@/features/places/core";
import { addPackingItemsFor, addStarterListFor, updatePackingItemFor } from "@/features/packing/core";
import { createPlanItemFor, updatePlanItemFor } from "@/features/plan/core";
import { deleteTripFor, updateTripFor } from "@/features/trips/core";
import { createWishFor, deleteWishFor, setWishHeartFor, takeWishFor, updateWishFor } from "@/features/wishes/core";
import { createPrismaClient, type Db } from "@/lib/db-client";
import { todayIn } from "@/lib/time-zone";
import { addPartner, seedCouple, testDb } from "./db";
import { makeJpeg } from "./images";

/** Some rounds at the same time, each with a book of its own. */
const AT_ONCE = 6;
// In each round one person holds the book and two wait for it. Everybody needs a connection, or they would wait for
// that and not for the book.
process.env.DB_POOL_MAX = String(2 * AT_ONCE + 2);
const db = testDb();
export const second = createPrismaClient(process.env.TEST_DATABASE_URL!);

/** "ok", or why it has failed. */
export const outcome = (result: unknown) => (result instanceof Error ? `${(result as { code?: string }).code} ${result}` : "ok");

/** Calls `play` for each of them, with a new book. */
export async function rounds<T, R>(all: readonly T[], play: (one: T, book: Book) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < all.length; i += AT_ONCE) {
    results.push(...(await Promise.all(all.slice(i, i + AT_ONCE).map(async (one) => play(one, await book())))));
  }
  return results;
}

const PHOTOS = 12;

const photoOf = (coupleSpaceId: string, i: number) => `photo${i} ${coupleSpaceId}`;
async function book() {
  const a = await seedCouple(db, "A");
  const coupleSpaceId = a.space.id;
  const [alex, sam] = [{ coupleSpaceId, userId: a.user.id }, { coupleSpaceId, userId: (await addPartner(db, coupleSpaceId)).id }];
  await db.mediaAsset.createMany({
    data: Array.from({ length: PHOTOS + 1 }, (_, i) => ({
      id: photoOf(coupleSpaceId, i), coupleSpaceId, tripId: a.trip.id, uploadedById: i % 2 ? sam.userId : alex.userId, memoryEntryId: a.memory.id,
      storageKey: `s${i} ${coupleSpaceId}`, thumbnailKey: `t${i} ${coupleSpaceId}`, mimeType: "image/webp", sizeBytes: 1, width: 1, height: 1,
    })),
  });
  const wish = await db.wish.create({ data: { coupleSpaceId, addedById: alex.userId, name: "w", hearts: { create: { userId: alex.userId } } } });
  const day = new Date("2020-01-01");
  const letter = await db.letter.create({
    data: { coupleSpaceId, authorId: alex.userId, recipientId: sam.userId, content: "l", writtenOn: day, opensOn: day, opensAt: day },
  });
  const binned = (await deleteMediaFor(db, alex, photoOf(coupleSpaceId, PHOTOS)))!;
  return { ...a, coupleSpaceId, alex, sam, wish, letter, binned, photo: photoOf(coupleSpaceId, 0) };
}
export type Book = Awaited<ReturnType<typeof book>>;

/** All photos of the book, as somebody sees them who has just opened the page. */
const ticked = (b: Book) => {
  const ids = Array.from({ length: PHOTOS }, (_, i) => photoOf(b.coupleSpaceId, i));
  return { tripId: b.trip.id, ids, was: Object.fromEntries(ids.map((id) => [id, b.memory.id])) };
};
const words = { title: "t", content: "c", happenedAt: new Date(), mood: null, tags: ["new", "food"] };
const place = { name: "p", address: null, note: null, latitude: null, longitude: null };
const meal = { name: "n", category: "food", currency: "JPY", planned: null, spent: 1 } as const;
const forTomorrow = { content: "l", day: addDays(todayIn("UTC"), 1) };
const file = await makeJpeg(8, 8);
const nowhere = { put: async () => {}, get: async () => null, delete: async () => {} };
export const changes: Record<string, (b: Book, by?: Db) => Promise<unknown>> = {
  "deletes the trip": (b, by = second) => deleteTripFor(by, b.sam, b.trip.id),
  "deletes a photo": (b, by = second) => deleteMediaFor(by, b.sam, b.photo),
  "loves all photos": (b, by = second) => setPhotoHeartsFor(by, b.sam, ticked(b).ids, true),
  "chooses the cover": (b, by = second) => setTripCoverFor(by, b.coupleSpaceId, b.trip.id, b.photo),
  "deletes the memory": (b, by = second) => deleteMemoryFor(by, b.sam, b.memory.id),
  "deletes the place": (b, by = second) => deletePlaceFor(by, b.sam, b.place.id),
  "edits the place": (b, by = second) => updatePlaceFor(by, b.coupleSpaceId, b.place.id, place),
  "adds a place": (b, by = second) => createPlaceFor(by, b.coupleSpaceId, b.trip.id, place),
  "edits the memory": (b, by = second) => updateMemoryFor(by, b.coupleSpaceId, b.memory.id, words),
  "writes a memory": (b, by = second) => createMemoryFor(by, b.alex, b.trip.id, { ...words, tags: [...words.tags].reverse() }),
  "adds a photo to the memory": (b, by = second) =>
    createMediaFor(by, nowhere, b.sam, { tripId: b.trip.id, memoryId: b.memory.id, file }).catch((err) => {
      if (!(err instanceof MediaError)) throw err; // the memory or the trip is gone
    }),
  "adds a side to the memory": (b, by = second) => changeSideFor(by, b.sam, b.memory.id, { heart: true }),
  "lets the chatbot use the memory": (b, by = second) => allowMemoryFor(by, b.sam, b.memory.id),
  "puts all photos into the memory": (b, by = second) => putIntoMemoryFor(by, b.coupleSpaceId, ticked(b), b.memory.id),
  "writes a memory with all photos": (b, by = second) => writeMemoryWithFor(by, b.sam, ticked(b), words),
  "deletes all photos": (b, by = second) => deletePhotosFor(by, b.sam, ticked(b)),
  "brings a photo back": (b, by = second) => bringBackFor(by, b.sam, b.binned),
  "empties the bin": (b, by = second) => emptyBinFor(by, b.sam, new Date()),
  "writes down who paid": (b, by = second) => addBudgetItemFor(by, b.coupleSpaceId, b.trip.id, { ...meal, paidById: b.alex.userId, paidForId: b.sam.userId }),
  "writes down money given back": (b, by = second) =>
    addPaybackFor(by, b.coupleSpaceId, b.trip.id, { fromId: b.sam.userId, currency: "JPY", amount: 1 }, { last: null }),
  "adds a wish": (b, by = second) => createWishFor(by, b.sam, place),
  "edits the wish": (b, by = second) => updateWishFor(by, b.coupleSpaceId, b.wish.id, place),
  "likes the wish": (b, by = second) => setWishHeartFor(by, b.sam, b.wish.id, true),
  "takes the wish into the trip": (b, by = second) => takeWishFor(by, b.coupleSpaceId, b.wish.id, b.trip.id),
  "deletes the wish": (b, by = second) => deleteWishFor(by, b.coupleSpaceId, b.wish.id),
  "names the wish in the plan": (b, by = second) =>
    createPlanItemFor(by, b.coupleSpaceId, b.trip.id, { title: "t", note: null, day: null, startsAt: null, placeId: b.wish.id }),
  "writes a letter": (b, by = second) => createLetterFor(by, b.sam, b.alex.userId, forTomorrow, { timeZone: "UTC" }),
  "opens the letter": (b, by = second) => openLetterFor(by, b.sam, b.letter.id),
  "takes the letter back": (b, by = second) => deleteLetterFor(by, b.alex, b.letter.id),
};

const longAgo = new Date("2020-01-01");
const idea = { title: "t", note: null, day: null, startsAt: null, placeId: null };
const flight = { kind: "flight", title: "t", day: "2020-01-01", startsAt: null, endDay: null, endsAt: null, number: null, address: null, note: null } as const;
const booked = async (b: Book, by: Db) => (await by.booking.create({ data: { ...flight, day: longAgo, tripId: b.trip.id } })).id;
/** The rest. Trying each of them with each of the others would take too long. */
export const moreChanges: Record<string, (b: Book, by?: Db) => Promise<unknown>> = {
  "deletes a photo for good": (b, by = second) => deleteForGoodFor(by, b.sam, b.binned),
  "is the daily run, and the bin has something old in it": async (b, by = second) => {
    await by.binEntry.update({ where: { id: b.binned }, data: { deletedAt: longAgo } });
    await emptyOldBins(by);
  },
  "edits the trip": (b, by = second) => updateTripFor(by, b.coupleSpaceId, b.trip.id, { title: "t", description: null, startDate: null, endDate: null }),
  "says when a photo was taken": (b, by = second) => setPhotoDayFor(by, b.coupleSpaceId, [b.photo], longAgo),
  "changes a line of the plan": async (b, by = second) => {
    const { id } = await by.planItem.create({ data: { ...idea, tripId: b.trip.id } });
    return updatePlanItemFor(by, b.coupleSpaceId, id, idea);
  },
  "adds something to pack": (b, by = second) => addPackingItemsFor(by, b.coupleSpaceId, { tripId: b.trip.id, names: ["n"], carrierId: null }),
  "begins the packing list": (b, by = second) => addStarterListFor(by, b.coupleSpaceId, b.trip.id, ["n"]),
  "changes something to pack": async (b, by = second) => {
    const { id } = await by.packingItem.create({ data: { tripId: b.trip.id, name: "n" } });
    return updatePackingItemFor(by, b.coupleSpaceId, id, { name: "m", carrierId: null });
  },
  "changes a line of the budget": async (b, by = second) => {
    const { id } = await by.budgetItem.create({ data: { ...meal, tripId: b.trip.id } });
    return updateBudgetItemFor(by, b.coupleSpaceId, id, { ...meal, paidById: null, paidForId: null });
  },
  "adds a booking": (b, by = second) => createBookingFor(by, b.coupleSpaceId, b.trip.id, flight),
  "changes a booking": async (b, by = second) => updateBookingFor(by, b.coupleSpaceId, await booked(b, by), { ...flight, title: "n" }),
  "deletes a booking": async (b, by = second) => deleteBookingFor(by, b.coupleSpaceId, await booked(b, by)),
  "adds a ticket": async (b, by = second) => addTicketFor(by, nowhere, b.sam, { bookingId: await booked(b, by), file }),
  "deletes a ticket": async (b, by = second) => {
    const files = { storageKey: `k ${b.coupleSpaceId}`, thumbnailKey: `l ${b.coupleSpaceId}`, mimeType: "image/webp", sizeBytes: 1, width: 1, height: 1 };
    const { id } = await by.ticket.create({ data: { ...files, coupleSpaceId: b.coupleSpaceId, bookingId: await booked(b, by) } });
    return deleteTicketFor(by, b.coupleSpaceId, id);
  },
  "edits a letter": async (b, by = second) => {
    const opensOn = new Date(forTomorrow.day);
    const { id } = await by.letter.create({ data: { coupleSpaceId: b.coupleSpaceId, authorId: b.sam.userId, recipientId: b.alex.userId, content: "l", writtenOn: longAgo, opensOn, opensAt: opensOn } });
    return updateLetterFor(by, b.sam, id, forTomorrow, { timeZone: "UTC" });
  },
};
