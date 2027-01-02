// Gone for good means gone: rows and files, also when the storage or the database fails in between. Until somebody says
// so, or for 30 days, what was deleted lies in the bin with its files (tests/bin.test.ts).
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { recordAudit } from "@/features/audit/core";
import { deleteForGoodFor } from "@/features/bin/core";
import { createMediaFor, deleteMediaFor } from "@/features/media/core";
import { deleteMarkedFiles } from "@/features/media/files";
import { TABLES_WITH_FILES } from "@/features/media/tables";
import { deleteMemoryFor } from "@/features/memories/core";
import { deletePlaceFor } from "@/features/places/core";
import { deleteTripFor } from "@/features/trips/core";
import type { Db } from "@/lib/db-client";
import { resetDb, seedTwoCouples, testDb } from "./support/db";
import { makeJpeg } from "./support/images";
import { TestStorage } from "./support/storage";

const db = testDb();
let dir: string;
let storage: TestStorage;
let s: Awaited<ReturnType<typeof seedTwoCouples>>;

beforeEach(async () => {
  await resetDb(db);
  s = await seedTwoCouples(db);
  dir = await mkdtemp(join(tmpdir(), "mt-deletion-"));
  storage = new TestStorage(dir);
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const actor = (who: "a" | "b" = "a") => ({ coupleSpaceId: s[who].space.id, userId: s[who].user.id });
const upload = async (who: "a" | "b" = "a", using: Db = db) =>
  createMediaFor(using, storage, actor(who), { tripId: s[who].trip.id, memoryId: null, file: await makeJpeg(64, 48) });
const marked = () => db.fileDeletion.count();
/** Out of the bin as well. */
const forGood = (entryId: string | null) => deleteForGoodFor(db, actor(), entryId!);
const log = () => db.auditLog.findMany({ select: { userId: true, action: true, resourceType: true, resourceId: true } });

it("every table with files is on the list, or leaving and deleting the book would forget them", async () => {
  const tables = await db.$queryRaw<{ name: string }[]>`
    SELECT table_name AS "name" FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'storageKey'`;
  expect(tables.map(({ name }) => name).sort()).toEqual([...TABLES_WITH_FILES].sort());
});

describe("deleting photos and trips", () => {
  it("a photo: the row and both files go, other photos stay", async () => {
    const [gone, kept] = [await upload(), await upload()];
    const entryId = await deleteMediaFor(db, actor(), gone.id);
    expect(await deleteMarkedFiles(db, storage)).toEqual({ deleted: 0, failed: 0 }); // still in the bin
    await forGood(entryId);
    expect(await deleteMarkedFiles(db, storage)).toEqual({ deleted: 2, failed: 0 });

    const row = await db.mediaAsset.findUniqueOrThrow({ where: { id: kept.id } });
    expect(await db.mediaAsset.count()).toBe(1);
    expect(await storage.files()).toEqual([row.storageKey, row.thumbnailKey].sort());
    expect(await marked()).toBe(0);
  });

  it("a trip: all its photos and files go, the other couple's stay", async () => {
    await Promise.all([upload(), upload(), upload()]);
    const other = await upload("b");
    await forGood(await deleteTripFor(db, actor(), s.a.trip.id));
    expect(await deleteMarkedFiles(db, storage)).toEqual({ deleted: 6, failed: 0 });
    expect(await db.mediaAsset.findMany({ select: { id: true } })).toEqual([{ id: other.id }]);
    expect(await storage.files()).toHaveLength(2);
  });

  it("someone else's trip or photo: nothing is deleted, marked or logged", async () => {
    const photo = await upload();
    expect(await deleteMediaFor(db, actor("b"), photo.id)).toBeNull();
    expect(await deleteTripFor(db, actor("b"), s.a.trip.id)).toBeNull();
    expect(await deletePlaceFor(db, actor("b"), s.a.place.id)).toBeNull();
    expect(await deleteMemoryFor(db, actor("b"), s.a.memory.id)).toBeNull();
    expect([await db.mediaAsset.count(), await db.binEntry.count(), await marked(), await db.auditLog.count()]).toEqual([1, 0, 0, 0]);
  });

  it("rows and marks are one step: if the deletion fails, nothing is in the bin and no file is marked", async () => {
    await upload();
    const broken = cannotSave("AuditLog");
    await expect(deleteTripFor(broken, actor(), s.a.trip.id)).rejects.toThrow("database is down");
    expect([await db.trip.count(), await db.mediaAsset.count(), await db.binEntry.count(), await db.binPhoto.count()]).toEqual([2, 1, 0, 0]);

    const entryId = (await deleteTripFor(db, actor(), s.a.trip.id))!;
    await expect(deleteForGoodFor(broken, actor(), entryId)).rejects.toThrow("database is down");
    expect([await db.binEntry.count(), await db.binPhoto.count(), await marked()]).toEqual([1, 1, 0]);
  });

  it("an upload during the deletion of its trip never leaves a file behind", async () => {
    for (let round = 0; round < 8; round++) {
      const trip = await db.trip.create({ data: { coupleSpaceId: s.a.space.id, title: "Short" } });
      const file = await makeJpeg(64, 48);
      await Promise.allSettled([
        createMediaFor(db, storage, actor(), { tripId: trip.id, memoryId: null, file }),
        createMediaFor(db, storage, actor(), { tripId: trip.id, memoryId: null, file }),
        new Promise((later) => setTimeout(later, round * 3)).then(() => deleteTripFor(db, actor(), trip.id)),
      ]);
    }
    await deleteMarkedFiles(db, storage);
    // What was finished before the deletion is in the bin, and only that.
    expect([await db.mediaAsset.count(), await marked()]).toEqual([0, 0]);
    expect(await storage.files()).toHaveLength(2 * (await db.binPhoto.count()));
    await Promise.all((await db.binEntry.findMany()).map((entry) => forGood(entry.id)));
    await deleteMarkedFiles(db, storage);
    expect([await db.binPhoto.count(), await marked(), await storage.files()]).toEqual([0, 0, []]);
  });
});

describe("when the storage fails", () => {
  it("keeps the marks of the failed files, and the next run finishes", async () => {
    await Promise.all([upload(), upload()]);
    await forGood(await deleteTripFor(db, actor(), s.a.trip.id));
    storage.failing = (action, key) => action === "delete" && key.endsWith("-thumb.webp");
    expect(await deleteMarkedFiles(db, storage)).toEqual({ deleted: 2, failed: 2 });
    expect([await marked(), (await storage.files()).length]).toEqual([2, 2]);

    storage.failing = () => false;
    expect(await deleteMarkedFiles(db, storage)).toEqual({ deleted: 2, failed: 0 });
    expect([await marked(), await storage.files()]).toEqual([0, []]);
  });

  it("does not stop at a few broken files, but does when everything fails", async () => {
    const keys = Array.from({ length: 50 }, (_, i) => `book/${String(i).padStart(2, "0")}.webp`);
    await db.fileDeletion.createMany({ data: keys.map((key) => ({ key })) });
    let calls = 0;
    storage.failing = () => ++calls > 0;
    expect(await deleteMarkedFiles(db, storage)).toEqual({ deleted: 0, failed: 20 });
    expect(calls).toBe(20);
    storage.failing = (_, key) => key < "book/19";
    expect(await deleteMarkedFiles(db, storage)).toEqual({ deleted: 31, failed: 19 });
  });

  it("a file that is already gone counts as deleted", async () => {
    await db.fileDeletion.create({ data: { key: "book/never-existed.webp" } });
    expect(await deleteMarkedFiles(db, storage)).toEqual({ deleted: 1, failed: 0 });
    expect(await marked()).toBe(0);
  });
});

describe("an upload that breaks off leaves no file behind", () => {
  it("when the row cannot be saved", async () => {
    await expect(upload("a", cannotSave("MediaAsset"))).rejects.toThrow("database is down");
    expect([await storage.files(), await marked(), await db.mediaAsset.count()]).toEqual([[], 0, 0]);
  });

  it("when the second file cannot be stored", async () => {
    storage.failing = (action, key) => action === "put" && key.endsWith("-thumb.webp");
    await expect(upload()).rejects.toThrow("storage is down");
    expect([await storage.files(), await marked(), await db.mediaAsset.count()]).toEqual([[], 0, 0]);
  });

  it("when the storage then fails completely, a later run deletes the file", async () => {
    storage.failing = (action, key) => action === "delete" || key.endsWith("-thumb.webp");
    await expect(upload()).rejects.toThrow("storage is down");
    expect([(await storage.files()).length, await marked()]).toEqual([1, 2]);

    storage.failing = () => false;
    // Another deletion at this moment must not touch files of an upload that may still be running.
    expect(await deleteMarkedFiles(db, storage)).toEqual({ deleted: 0, failed: 0 });
    await db.fileDeletion.updateMany({ data: { createdAt: new Date() } }); // an hour later
    expect(await deleteMarkedFiles(db, storage)).toEqual({ deleted: 2, failed: 0 });
    expect(await storage.files()).toEqual([]);
  });

  it("keeps the files when the photo was saved and only the answer got lost", async () => {
    const lostAnswer = new Proxy(db, {
      get: (target, name) =>
        name === "$transaction"
          ? async (...args: Parameters<Db["$transaction"]>) => {
              await target.$transaction(...args);
              throw new Error("connection lost");
            }
          : Reflect.get(target, name),
    });
    await expect(upload("a", lostAnswer)).rejects.toThrow("connection lost");
    expect([await db.mediaAsset.count(), (await storage.files()).length, await marked()]).toEqual([1, 2, 0]);
  });

  it("a finished upload leaves no marks", async () => {
    await upload();
    expect([(await storage.files()).length, await marked()]).toEqual([2, 0]);
  });
});

describe("the audit log", () => {
  it("has one line per deletion: who, what, which, and nothing else", async () => {
    const { userId } = actor();
    const photo = await upload();
    await deleteMediaFor(db, actor(), photo.id);
    await deletePlaceFor(db, actor(), s.a.place.id);
    await deleteMemoryFor(db, actor(), s.a.memory.id);
    await deleteTripFor(db, actor(), s.a.trip.id);
    expect(await log()).toEqual([
      { userId, action: "photo.delete", resourceType: "photo", resourceId: photo.id },
      { userId, action: "place.delete", resourceType: "place", resourceId: s.a.place.id },
      { userId, action: "memory.delete", resourceType: "memory", resourceId: s.a.memory.id },
      { userId, action: "trip.delete", resourceType: "trip", resourceId: s.a.trip.id },
    ]);
  });

  it("two people deleting the same thing at once write one line", async () => {
    const photo = await upload();
    await Promise.all([
      ...[1, 2, 3].map(() => deleteMediaFor(db, actor(), photo.id)),
      ...[1, 2, 3].map(() => deletePlaceFor(db, actor(), s.a.place.id)),
      ...[1, 2, 3].map(() => deleteMemoryFor(db, actor(), s.a.memory.id)),
    ]);
    expect((await log()).map((line) => line.action).sort()).toEqual(["memory.delete", "photo.delete", "place.delete"]);
  });

  it("forgets lines older than a year when a new one is written, only in its own book", async () => {
    const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60_000);
    const line = (who: "a" | "b", days: number) => ({ ...actor(who), action: "auth.login", createdAt: daysAgo(days) });
    await db.auditLog.createMany({ data: [line("a", 400), line("a", 366), line("a", 364), line("b", 400)] });
    await recordAudit(db, { ...actor(), action: "auth.login" });
    expect(await db.auditLog.count({ where: { coupleSpaceId: s.a.space.id } })).toBe(2);
    expect(await db.auditLog.count({ where: { coupleSpaceId: s.b.space.id } })).toBe(1);
  });
});

/** The real database, except that it cannot save new rows of one kind. */
function cannotSave(model: "MediaAsset" | "AuditLog"): Db {
  const stop = (current: string) => {
    if (current === model) throw new Error("database is down");
  };
  return db.$extends({
    query: {
      $allModels: {
        create({ model: current, args, query }) {
          stop(current);
          return query(args);
        },
        createMany({ model: current, args, query }) {
          stop(current);
          return query(args);
        },
      },
    },
  }) as unknown as Db;
}
