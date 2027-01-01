// Both people change something at the same moment, or one leaves or deletes the book meanwhile. Whoever is
// second waits; nobody gets a "deadlock detected" and an error page.
import { afterAll, describe, expect, it } from "vitest";
import { allowMemoryFor } from "@/features/ai-memory/core";
import { addBudgetItemFor, addPaybackFor } from "@/features/budget/core";
import { createMediaFor, deleteMediaFor, setTripCoverFor } from "@/features/media/core";
import { MediaError } from "@/features/media/errors";
import { deletePhotosFor, putIntoMemoryFor, writeMemoryWithFor } from "@/features/media/tidy";
import { changeSideFor, createMemoryFor, deleteMemoryFor, updateMemoryFor } from "@/features/memories/core";
import { createPlaceFor, deletePlaceFor, updatePlaceFor } from "@/features/places/core";
import { agreeToBookDeletionFor, leaveBookFor, requestBookDeletionFor } from "@/features/privacy/core";
import { deleteTripFor } from "@/features/trips/core";
import { createPrismaClient, type Db } from "@/lib/db-client";
import { addPartner, resetDb, seedTwoCouples, testDb } from "./support/db";
import { makeJpeg } from "./support/images";

const db = testDb();
const second = createPrismaClient(process.env.TEST_DATABASE_URL!); // so that nobody waits for a free connection
afterAll(() => second.$disconnect());

const ROUNDS = 12;
const PHOTOS = 60; // makes a deletion take long enough to meet the other one

async function book() {
  await resetDb(db);
  const { a } = await seedTwoCouples(db);
  const coupleSpaceId = a.space.id;
  const [alex, sam] = [{ coupleSpaceId, userId: a.user.id }, { coupleSpaceId, userId: (await addPartner(db, coupleSpaceId)).id }];
  await db.mediaAsset.createMany({
    data: Array.from({ length: PHOTOS }, (_, i) => ({
      id: `photo${i}`, coupleSpaceId, tripId: a.trip.id, uploadedById: i % 2 ? sam.userId : alex.userId, memoryEntryId: a.memory.id,
      storageKey: `s${i}`, thumbnailKey: `t${i}`, mimeType: "image/webp", sizeBytes: 1, width: 1, height: 1,
    })),
  });
  return { ...a, coupleSpaceId, alex, sam };
}
type Book = Awaited<ReturnType<typeof book>>;

/** All photos of the book, as somebody sees them who has just opened the page. */
const ticked = (b: Book) => {
  const ids = Array.from({ length: PHOTOS }, (_, i) => `photo${i}`);
  return { tripId: b.trip.id, ids, was: Object.fromEntries(ids.map((id) => [id, b.memory.id])) };
};
const words = { title: "t", content: "c", happenedAt: new Date(), mood: null, tags: ["new", "food"] };
const place = { name: "p", address: null, note: null, latitude: null, longitude: null };
const meal = { name: "n", category: "food", currency: "JPY", planned: null, spent: 1 } as const;
const file = await makeJpeg(8, 8);
const nowhere = { put: async () => {}, get: async () => null, delete: async () => {} };
const changes: Record<string, (b: Book, by?: Db) => Promise<unknown>> = {
  "deletes the trip": (b, by = second) => deleteTripFor(by, b.sam, b.trip.id),
  "deletes a photo": (b, by = second) => deleteMediaFor(by, b.sam, "photo0"),
  "chooses the cover": (b, by = second) => setTripCoverFor(by, b.coupleSpaceId, b.trip.id, "photo0"),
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
  "writes down who paid": (b, by = second) => addBudgetItemFor(by, b.coupleSpaceId, b.trip.id, { ...meal, paidById: b.alex.userId, paidForId: b.sam.userId }),
  "writes down money given back": (b, by = second) =>
    addPaybackFor(by, b.coupleSpaceId, b.trip.id, { fromId: b.sam.userId, currency: "JPY", amount: 1 }, { last: null }),
};
const isDeadlock = (r: PromiseSettledResult<unknown>) =>
  r.status === "rejected" && /deadlock|40P01|P2034/i.test(`${(r.reason as { code?: string }).code} ${r.reason}`);

const names = Object.keys(changes);
const pairs = names.flatMap((one, i) => names.slice(i).map((other) => [one, other]));
it.each(pairs)("one %s while the other %s", async (one, other) => {
  for (let round = 0; round < 6; round++) {
    const b = await book();
    // Trying to change what the other has just deleted may fail, but only by saying that it is gone.
    const results = await Promise.allSettled([changes[one](b, db), changes[other](b, second)]);
    expect(results.map((r) => (r.status === "rejected" ? String((r.reason as { code?: string }).code ?? r.reason) : "ok"))).toEqual(["ok", "ok"]);
  }
});

describe.each(Object.entries(changes))("Sam %s", (_name, change) => {
  it.each(["leaves", "agrees to delete the book"])("while Alex %s", async (what) => {
    for (let round = 0; round < ROUNDS; round++) {
      const b = await book();
      if (what !== "leaves") await requestBookDeletionFor(db, b.sam);
      const end = () => (what === "leaves" ? leaveBookFor(db, b.alex, { alone: false, deleteMyPhotos: true }) : agreeToBookDeletionFor(db, b.alex));
      const after = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
      const results = await Promise.allSettled([after(Math.max(0, 5 - round)).then(() => change(b)), after(Math.max(0, round - 5)).then(end)]);
      expect(results.filter(isDeadlock)).toEqual([]);
      expect(results[1].status).toBe("fulfilled");
    }
  });
});
