// The daily clean-up: who may start it, and that a deletion is finished even when nobody is left.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMediaFor, deleteMediaFor } from "@/features/media/core";
import { deleteMarkedFiles, expectUpload } from "@/features/media/files";
import { leaveBookFor } from "@/features/privacy/core";
import { handleDailyCleanup } from "@/features/privacy/daily";
import { config, proxy } from "@/proxy";
import vercel from "@/vercel.json";
import { NextRequest } from "next/server";
import { resetDb, seedTwoCouples, testDb } from "./support/db";
import { makeJpeg } from "./support/images";
import { TestStorage } from "./support/storage";

const db = testDb();
const SECRET = "a-secret-that-only-vercel-knows";
const DAY_MS = 24 * 60 * 60_000;
let dir: string;
let storage: TestStorage;
let s: Awaited<ReturnType<typeof seedTwoCouples>>;

beforeEach(async () => {
  await resetDb(db);
  s = await seedTwoCouples(db);
  dir = await mkdtemp(join(tmpdir(), "mt-daily-"));
  storage = new TestStorage(dir);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true });
});

const run = async (authorization: string | null = `Bearer ${SECRET}`, secret: string | undefined = SECRET) => {
  const headers = authorization === null ? undefined : { authorization };
  const res = await handleDailyCleanup(new Request("http://app.test/api/cron/cleanup", { headers }), { db, getStorage: () => storage, secret });
  return { status: res.status, body: await res.json() };
};
const actor = () => ({ coupleSpaceId: s.a.space.id, userId: s.a.user.id });

describe("who may start it", () => {
  it.each([null, "", "Bearer ", "Bearer wrong", SECRET, `Bearer ${SECRET}x`, `Bearer ${SECRET.slice(1)}`])("not with %j", async (authorization) => {
    expect(await run(authorization)).toEqual({ status: 401, body: { ok: false } });
  });
  it("nobody when no secret is set, not even with an empty one", async () => {
    for (const secret of [undefined, ""]) for (const given of ["Bearer ", "Bearer undefined"]) {
      const res = await handleDailyCleanup(new Request("http://app.test", { headers: { authorization: given } }), { db, getStorage: () => storage, secret });
      expect(res.status).toBe(401);
    }
  });
  it("Vercel reaches the route without a session cookie", () => {
    const [{ path }] = vercel.crons;
    expect(new RegExp(`^${config.matcher[0]}$`).test(path)).toBe(true);
    expect(proxy(new NextRequest(`http://app.test${path}`)).headers.get("x-middleware-next")).toBe("1");
  });
});

describe("what it does", () => {
  it("deletes the photos of a book that was deleted while the storage was down, with nobody left", async () => {
    await createMediaFor(db, storage, actor(), { tripId: s.a.trip.id, memoryId: null, file: await makeJpeg(64, 48) });
    storage.failing = () => true;
    await db.coupleSpace.delete({ where: { id: s.b.space.id } });
    await db.user.delete({ where: { id: s.b.user.id } });
    await leaveBookFor(db, actor(), { alone: true, deleteMyPhotos: false });
    await deleteMarkedFiles(db, storage);
    expect([await db.coupleSpace.count(), await db.user.count(), (await storage.files()).length]).toEqual([0, 0, 2]);

    expect(await run()).toEqual({ status: 500, body: { ok: false, deleted: 0, failed: 2 } });
    storage.failing = () => false;
    expect(await run()).toEqual({ status: 200, body: { ok: true, deleted: 2, failed: 0 } });
    expect([await db.fileDeletion.count(), (await storage.files()).length]).toEqual([0, 0]);
  });

  it("deletes what a broken-off upload has left, but not the files of an upload that is running", async () => {
    await Promise.all(["x/old.webp", "x/running.webp"].map((key) => storage.put(key, Buffer.from("x"))));
    await expectUpload(db, ["x/old.webp", "x/running.webp"]);
    await db.fileDeletion.update({ where: { key: "x/old.webp" }, data: { createdAt: new Date(Date.now() - 1000) } });
    expect(await run()).toMatchObject({ body: { deleted: 1, failed: 0 } });
    expect(await storage.files()).toEqual(["x/running.webp"]);
  });

  it("empties the bin of what has been in it for 30 days, with the files, also in a book nobody opens any more", async () => {
    const upload = async () => createMediaFor(db, storage, actor(), { tripId: s.a.trip.id, memoryId: null, file: await makeJpeg(64, 48) });
    const [old, young] = [await deleteMediaFor(db, actor(), (await upload()).id), await deleteMediaFor(db, actor(), (await upload()).id)];
    const at = (days: number) => ({ deletedAt: new Date(Date.now() - days * DAY_MS) });
    await db.binEntry.update({ where: { id: old! }, data: at(30) });
    await db.binEntry.update({ where: { id: young! }, data: at(29) });
    expect(await run()).toEqual({ status: 200, body: { ok: true, deleted: 2, failed: 0 } });
    expect((await db.binEntry.findMany()).map((entry) => entry.id)).toEqual([young]);
    expect(await storage.files()).toHaveLength(2);
  });

  it("forgets expired invites, old counters and log entries older than a year, and nothing else", async () => {
    const at = (days: number) => new Date(Date.now() + days * DAY_MS);
    const { id: coupleSpaceId } = s.a.space;
    const invite = (codeHash: string, days: number) => ({ coupleSpaceId, role: "partner", codeHash, expiresAt: at(days), askedByName: "Kim", askedByLineId: "U1" });
    await db.invite.createMany({ data: [invite("old", -1), invite("new", 1)] });
    await db.rateLimit.createMany({ data: [{ key: "old", count: 1, resetAt: at(-1) }, { key: "new", count: 1, resetAt: at(1) }] });
    await db.auditLog.createMany({ data: [-366, -364].map((days) => ({ coupleSpaceId, action: "auth.login", createdAt: at(days) })) });
    expect((await run()).status).toBe(200);
    expect((await db.invite.findMany()).map((row) => row.codeHash)).toEqual(["new"]);
    expect((await db.rateLimit.findMany()).map((row) => row.key)).toEqual(["new"]);
    expect(await db.auditLog.count()).toBe(1);
    expect(await db.trip.count()).toBe(2);
  });

  it("says in the answer and in the log only how many, never which", async () => {
    await storage.put("couple-1/private.webp", Buffer.from("x"));
    await db.fileDeletion.create({ data: { key: "couple-1/private.webp" } });
    storage.failing = () => true;
    const { body } = await run();
    const said = JSON.stringify([body, vi.mocked(console.error).mock.calls]);
    expect(said).toContain("1 stored file(s)");
    expect(said).not.toMatch(/private|couple-1/);
  });
});
