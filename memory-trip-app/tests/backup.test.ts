// The full circle: back up, restore into an empty database, compare. Needs PostgreSQL's programs (pg_dump).
import { spawnSync } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bringBackFor } from "@/features/bin/core";
import { deleteBookingFor } from "@/features/bookings/core";
import { deleteTripFor } from "@/features/trips/core";
import { createPrismaClient } from "@/lib/db-client";
import { LocalStorage } from "@/lib/storage/local";
import { backup, restore } from "@/scripts/backup/backup";
import { connectionEnv, postgres } from "@/scripts/backup/postgres";
import { resetDb, seedTwoCouples, testDb } from "./support/db";

describe("connection for the PostgreSQL programs", () => {
  it("reads every part of the address", () => {
    expect(connectionEnv("postgresql://an%40na:p%2Fw@db.example:5433/book?sslmode=require&channel_binding=require")).toEqual({
      PGHOST: "db.example", PGPORT: "5433", PGUSER: "an@na", PGPASSWORD: "p/w", PGDATABASE: "book", PGSSLMODE: "require", PGCHANNELBINDING: "require",
    });
    expect(connectionEnv("postgresql://u:p@localhost/book")).toEqual({ PGHOST: "localhost", PGUSER: "u", PGPASSWORD: "p", PGDATABASE: "book" });
  });
});

describe.skipIf(spawnSync("pg_dump", ["--version"]).error)("backup and restore", () => {
  const db = testDb();
  const url = process.env.TEST_DATABASE_URL!;
  const emptyUrl = new URL(url);
  emptyUrl.pathname += "_restore";
  const emptyName = emptyUrl.pathname.slice(1);
  let dir: string;
  let photos: LocalStorage;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "backup-test-"));
    photos = new LocalStorage(join(dir, "uploads"));
  });
  beforeEach(async () => {
    postgres("psql", ["-Xqc", `drop database if exists "${emptyName}"`, "-c", `create database "${emptyName}"`], connectionEnv(url));
    await resetDb(db);
  });
  afterAll(async () => {
    postgres("psql", ["-Xqc", `drop database if exists "${emptyName}"`], connectionEnv(url));
    await resetDb(db);
    await rm(dir, { recursive: true, force: true });
  });

  /** A photo with a title that would break a careless reader of the dump. */
  async function addPhoto(name: string, { space, trip }: Awaited<ReturnType<typeof seedTwoCouples>>["a"]) {
    const [storageKey, thumbnailKey] = [`${space.id}/${name}.webp`, `${space.id}/${name}-t.webp`];
    await photos.put(storageKey, Buffer.from(`full ${name}`));
    await photos.put(thumbnailKey, Buffer.from(`thumb ${name}`));
    await db.trip.update({ where: { id: trip.id }, data: { title: 'ทริป\t"tab"\n\\.\nend' } });
    await db.mediaAsset.create({ data: { coupleSpaceId: space.id, tripId: trip.id, storageKey, thumbnailKey, mimeType: "image/webp", sizeBytes: `full ${name}`.length, width: 1, height: 1 } });
    return storageKey;
  }

  it("brings back every row and every photo", async () => {
    const { a, b } = await seedTwoCouples(db);
    const keys = [await addPhoto("one", a), await addPhoto("two", b)];
    const made = await backup(url, photos, join(dir, "circle"));
    expect(made).toMatchObject({ files: 4, missing: [] });
    expect((await stat(made.folder)).mode & 0o077).toBe(0); // nobody else on the computer may read it

    const target = new LocalStorage(join(dir, "restored"));
    expect(await restore(emptyUrl.href, target, made.folder)).toEqual({ files: 4, missing: [], people: ["User A", "User B"] });
    const copy = createPrismaClient(emptyUrl.href);
    try {
      const everything = async (from: typeof db) => [
        await from.trip.findMany({ orderBy: { id: "asc" } }),
        await from.memoryEntry.findMany({ orderBy: { id: "asc" }, include: { tags: true } }),
        await from.mediaAsset.findMany({ orderBy: { id: "asc" } }),
        await from.coupleMember.findMany({ orderBy: { id: "asc" } }),
      ];
      expect(await everything(copy)).toEqual(await everything(db));
    } finally {
      await copy.$disconnect();
    }
    for (const key of keys) expect(await target.get(key)).toEqual(await photos.get(key));

    await expect(restore(emptyUrl.href, target, made.folder)).rejects.toThrow("not empty");
  });

  it("has the photos in the bin too, so that they can still come back after a restore", async () => {
    const { a } = await seedTwoCouples(db);
    const alex = { coupleSpaceId: a.space.id, userId: a.user.id };
    const key = await addPhoto("binned", a);
    const entryId = (await deleteTripFor(db, alex, a.trip.id))!;
    const made = await backup(url, photos, join(dir, "bin"));
    expect(made).toMatchObject({ files: 2, missing: [] });

    const target = new LocalStorage(join(dir, "restored-bin"));
    expect(await restore(emptyUrl.href, target, made.folder)).toMatchObject({ files: 2, missing: [] });
    const copy = createPrismaClient(emptyUrl.href);
    try {
      expect(await bringBackFor(copy, alex, entryId)).toBeNull();
      expect(await copy.mediaAsset.findFirstOrThrow()).toMatchObject({ storageKey: key, tripId: a.trip.id });
    } finally {
      await copy.$disconnect();
    }
    expect(await target.get(key)).toEqual(await photos.get(key));
  });

  it("has the pictures of tickets too, those in the bin as well", async () => {
    const { a } = await seedTwoCouples(db);
    const keys: string[] = [];
    for (const name of ["kept", "binned"]) {
      const { id: bookingId } = await db.booking.create({ data: { tripId: a.trip.id, kind: "train", title: name, day: new Date("2026-04-01") } });
      const [storageKey, thumbnailKey] = [`${a.space.id}/${name}.webp`, `${a.space.id}/${name}-t.webp`];
      for (const key of [storageKey, thumbnailKey]) await photos.put(key, Buffer.from(key));
      await db.ticket.create({ data: { bookingId, coupleSpaceId: a.space.id, storageKey, thumbnailKey, mimeType: "image/webp", sizeBytes: storageKey.length, width: 1, height: 1 } });
      if (name === "binned") await deleteBookingFor(db, a.space.id, bookingId);
      keys.push(storageKey, thumbnailKey);
    }
    const made = await backup(url, photos, join(dir, "tickets"));
    expect(made).toMatchObject({ files: 4, missing: [] });
    const target = new LocalStorage(join(dir, "restored-tickets"));
    expect(await restore(emptyUrl.href, target, made.folder)).toMatchObject({ files: 4, missing: [] });
    for (const key of keys) expect((await target.get(key))?.toString()).toBe(key);
  });

  it("still restores a backup from before there was a bin, but nothing that is no backup of this app", async () => {
    await addPhoto("old", (await seedTwoCouples(db)).a);
    const { folder } = await backup(url, photos, join(dir, "old"));
    const withoutTable = (...names: string[]) =>
      postgres("pg_dump", ["--format=custom", `--file=${join(folder, "database.dump")}`, ...names.map((name) => `--exclude-table="${name}"`)], connectionEnv(url));
    withoutTable("PhotoHeart", "BinPhotoHeart", "BinPhoto", "BinTicket", "BinEntry", "Ticket", "Booking");
    expect(await restore(emptyUrl.href, new LocalStorage(join(dir, "restored-old")), folder)).toMatchObject({ files: 2, missing: [], people: ["User A", "User B"] });
    withoutTable("MediaAsset");
    postgres("psql", ["-Xqc", `drop database "${emptyName}"`, "-c", `create database "${emptyName}"`], connectionEnv(url));
    await expect(restore(emptyUrl.href, photos, folder)).rejects.toThrow("no backup of this app");
  });

  it("leaves nothing behind in the database when it breaks off in the middle", async () => {
    await seedTwoCouples(db);
    const { folder } = await backup(url, photos, join(dir, "middle"));
    const sql = (text: string) => postgres("psql", ["-XAtqc", text], connectionEnv(emptyUrl.href)).trim();
    sql('create sequence "MediaAsset_seq_seq"'); // is in the way of the one in the backup
    await expect(restore(emptyUrl.href, photos, folder)).rejects.toThrow("psql failed");
    expect(sql("select count(*) from pg_tables where schemaname = 'public'")).toBe("0");
    sql('drop sequence "MediaAsset_seq_seq"');
    await restore(emptyUrl.href, photos, folder); // the same command works again
    expect(sql('select count(*) from "User"')).not.toBe("0");
  });

  it("does not bring back what people have ended: sessions, invites, requests, and what the AI may see", async () => {
    const { a } = await seedTwoCouples(db);
    const [coupleSpaceId, userId] = [a.space.id, a.user.id];
    await db.invite.create({ data: { coupleSpaceId, role: "partner", codeHash: "h", expiresAt: new Date(Date.now() + 1e6) } });
    await db.coupleSpace.update({ where: { id: coupleSpaceId }, data: { deletionRequestedById: userId, deletionRequestedAt: new Date() } });
    await db.user.update({ where: { id: userId }, data: { aiNoticeAt: new Date(), sessionVersion: 3 } });
    await db.chatSession.create({ data: { coupleSpaceId, userId, messages: { create: { role: "user", content: "c", forAi: true } } } });
    await db.aiMemory.create({ data: { userId, memoryEntryId: a.memory.id } });
    const { folder } = await backup(url, photos, join(dir, "ended"));
    await restore(emptyUrl.href, new LocalStorage(join(dir, "ended-photos")), folder);
    const copy = createPrismaClient(emptyUrl.href);
    try {
      expect(await copy.invite.count()).toBe(0);
      expect(await copy.coupleSpace.count({ where: { deletionRequestedById: { not: null } } })).toBe(0);
      expect(await copy.chatMessage.findMany({ select: { content: true, forAi: true } })).toEqual([{ content: "c", forAi: false }]);
      expect(await copy.aiMemory.count()).toBe(0);
      const people = await copy.user.findMany();
      expect(people.map((person) => person.aiNoticeAt)).toEqual([null, null]);
      expect(new Set(people.map((person) => person.sessionVersion)).size).toBe(2);
      for (const { sessionVersion } of people) expect(sessionVersion).toBeGreaterThan(1000);
    } finally {
      await copy.$disconnect();
    }
  });

  it("does not trust a damaged photo in the last backup, and says if there is no good one", async () => {
    const { a } = await seedTwoCouples(db);
    const key = await addPhoto("damaged", a);
    const to = join(dir, "damaged");
    const first = await backup(url, photos, to, new Date("2026-01-01"));
    await writeFile(join(first.folder, "photos", key), "");
    const second = await backup(url, photos, to, new Date("2026-01-02"));
    expect(second.missing).toEqual([]);
    expect(await readFile(join(second.folder, "photos", key), "utf8")).toBe("full damaged");

    await writeFile(join(second.folder, "photos", key), "full");
    await photos.put(key, Buffer.from("fu"));
    expect((await backup(url, photos, to, new Date("2026-01-03"))).missing).toEqual([key]);
  });

  it("does not replace a good photo with a damaged one from the backup", async () => {
    const { a } = await seedTwoCouples(db);
    const [cut, lost] = [await addPhoto("cut", a), await addPhoto("lost", a)];
    const { folder } = await backup(url, photos, join(dir, "cut"));
    for (const key of [cut, lost]) await writeFile(join(folder, "photos", key), "fu");
    await photos.delete(lost);
    expect(await restore(emptyUrl.href, photos, folder)).toMatchObject({ missing: [lost] });
    expect((await photos.get(cut))!.toString()).toBe("full cut");
  });

  it("downloads only new photos, and says which ones are missing", async () => {
    const { a } = await seedTwoCouples(db);
    await addPhoto("old", a);
    const to = join(dir, "again");
    await backup(url, photos, to, new Date("2026-01-01"));
    const lost = await addPhoto("lost", a);
    await photos.delete(lost);

    const get = vi.spyOn(photos, "get");
    const second = await backup(url, photos, to, new Date("2026-01-02"));
    expect(get.mock.calls.flat()).toEqual([lost, lost.replace(".webp", "-t.webp")]);
    get.mockRestore();
    expect(second).toMatchObject({ files: 4, missing: [lost] });
    expect(await readdir(to)).toEqual(["2026-01-01T00-00-00", "2026-01-02T00-00-00"]);
  });

  it("leaves nothing behind when it breaks off", async () => {
    const { a } = await seedTwoCouples(db);
    await addPhoto("unreachable", a);
    const down = { ...photos, get: () => Promise.reject(new Error("storage is down")) } as unknown as LocalStorage;
    await expect(backup(url, down, join(dir, "broken"))).rejects.toThrow("storage is down");
    expect(await readdir(join(dir, "broken"))).toEqual([]);
  });

  it("refuses a folder inside a repository", async () => {
    await expect(backup(url, photos, join(process.cwd(), "backups"))).rejects.toThrow("outside the repository");
  });
});
