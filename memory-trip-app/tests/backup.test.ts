// The full circle: back up, restore into an empty database, compare. Needs PostgreSQL's programs (pg_dump).
import { spawnSync } from "node:child_process";
import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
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
    await db.mediaAsset.create({ data: { coupleSpaceId: space.id, tripId: trip.id, storageKey, thumbnailKey, mimeType: "image/webp", sizeBytes: 4, width: 1, height: 1 } });
    return storageKey;
  }

  it("brings back every row and every photo", async () => {
    const { a, b } = await seedTwoCouples(db);
    const keys = [await addPhoto("one", a), await addPhoto("two", b)];
    const made = await backup(url, photos, join(dir, "circle"));
    expect(made).toMatchObject({ files: 4, missing: [] });
    expect((await stat(made.folder)).mode & 0o077).toBe(0); // nobody else on the computer may read it

    const target = new LocalStorage(join(dir, "restored"));
    expect(await restore(emptyUrl.href, target, made.folder)).toEqual({ files: 4, missing: [] });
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
