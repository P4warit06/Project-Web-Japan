// npm run book:remove: takes somebody out of a restored book who had left it after the backup.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createMediaFor } from "@/features/media/core";
import { leaveByName } from "@/scripts/book/leave";
import { addPartner, resetDb, seedTwoCouples, testDb } from "./support/db";
import { makeJpeg } from "./support/images";
import { TestStorage } from "./support/storage";

const db = testDb();
let dir: string;
let storage: TestStorage;
let keys: string[];

beforeEach(async () => {
  await resetDb(db);
  const { a, b } = await seedTwoCouples(db);
  await db.coupleSpace.delete({ where: { id: b.space.id } }); // the real site has one book
  const sam = await addPartner(db, a.space.id, "Sam");
  dir = await mkdtemp(join(tmpdir(), "mt-remove-"));
  storage = new TestStorage(dir);
  for (const userId of [a.user.id, sam.id]) {
    await createMediaFor(db, storage, { coupleSpaceId: a.space.id, userId }, { tripId: a.trip.id, memoryId: null, file: await makeJpeg(8, 8) });
  }
  keys = (await db.mediaAsset.findMany({ orderBy: { seq: "asc" } })).map((photo) => photo.storageKey);
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const names = async () => (await db.coupleMember.findMany({ include: { user: true } })).map((member) => member.user.displayName);
const stored = async () => (await Promise.all(keys.map((key) => storage.get(key)))).map(Boolean);

it("removes the person, and their photos only if asked to", async () => {
  expect(await leaveByName(db, storage, " Sam ", false)).toEqual({ deleted: 0, failed: 0 });
  expect([await names(), await stored()]).toEqual([["User A"], [true, true]]);
});

it("also deletes the files of their photos", async () => {
  expect(await leaveByName(db, storage, "Sam", true)).toEqual({ deleted: 2, failed: 0 });
  expect([await names(), await stored()]).toEqual([["User A"], [true, false]]);
});

it("changes nothing when it is not clear who is meant, or when nobody would be left", async () => {
  await expect(leaveByName(db, storage, "Tom", true)).rejects.toThrow("In the book: User A, Sam");
  await db.user.updateMany({ data: { displayName: "Sam" } });
  await expect(leaveByName(db, storage, "Sam", true)).rejects.toThrow("Both people");
  expect(await names()).toHaveLength(2);
  await db.coupleMember.deleteMany({ where: { role: "partner" } });
  await expect(leaveByName(db, storage, "Sam", true)).rejects.toThrow("Nobody else");
  expect(await names()).toHaveLength(1);
});
