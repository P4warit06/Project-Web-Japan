// One person changes something while the other leaves or deletes the book, at the same moment. Whoever is
// second waits; nobody gets a "deadlock detected" and an error page.
import { afterAll, describe, expect, it } from "vitest";
import { deleteMediaFor } from "@/features/media/core";
import { createMemoryFor, deleteMemoryFor, updateMemoryFor } from "@/features/memories/core";
import { deletePlaceFor } from "@/features/places/core";
import { agreeToBookDeletionFor, leaveBookFor, requestBookDeletionFor } from "@/features/privacy/core";
import { deleteTripFor } from "@/features/trips/core";
import { createPrismaClient } from "@/lib/db-client";
import { addPartner, resetDb, seedTwoCouples, testDb } from "./support/db";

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

const words = { title: "t", content: "c", happenedAt: new Date(), mood: null, tags: ["new", "food"] };
const changes: Record<string, (b: Book) => Promise<unknown>> = {
  "deletes the trip": (b) => deleteTripFor(second, b.sam, b.trip.id),
  "deletes a photo": (b) => deleteMediaFor(second, b.sam, "photo0"),
  "deletes the memory": (b) => deleteMemoryFor(second, b.sam, b.memory.id),
  "deletes the place": (b) => deletePlaceFor(second, b.sam, b.place.id),
  "edits the memory": (b) => updateMemoryFor(second, b.coupleSpaceId, b.memory.id, words),
  "writes a memory": (b) => createMemoryFor(second, b.coupleSpaceId, b.trip.id, words),
};
const isDeadlock = (r: PromiseSettledResult<unknown>) =>
  r.status === "rejected" && /deadlock|40P01|P2034/i.test(`${(r.reason as { code?: string }).code} ${r.reason}`);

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
