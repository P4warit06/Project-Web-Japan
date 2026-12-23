// Who belongs to a book. The rules that matter most are kept by the database itself, so they hold
// even when two requests arrive together or a future change forgets to check.
import { beforeEach, describe, expect, it } from "vitest";
import { recordAudit } from "@/features/audit/core";
import { memberByLineId, memberBySession } from "@/features/auth/members";
import { resetDb, seedTwoCouples, testDb } from "./support/db";

const db = testDb();
let s: Awaited<ReturnType<typeof seedTwoCouples>>;

beforeEach(async () => {
  await resetDb(db);
  s = await seedTwoCouples(db);
});

const newUser = (displayName: string, lineUserId?: string) => db.user.create({ data: { displayName, lineUserId } });
const join = (coupleSpaceId: string, userId: string, role: string) =>
  db.coupleMember.create({ data: { coupleSpaceId, userId, role } });

describe("finding a member", () => {
  it("by user id or by LINE id, always with the right book", async () => {
    await db.user.update({ where: { id: s.a.user.id }, data: { lineUserId: "U-alex" } });
    const alex = { id: s.a.user.id, displayName: "User A", coupleSpaceId: s.a.space.id };
    expect(await memberBySession(db, { userId: s.a.user.id, version: 0 })).toEqual(alex);
    expect(await memberByLineId(db, "U-alex")).toEqual(alex);
  });

  it("gives null for strangers, and for people who are in no book", async () => {
    const guest = await newUser("Guest", "U-guest");
    for (const id of ["nobody", "", guest.id]) expect(await memberBySession(db, { userId: id, version: 0 })).toBeNull();
    for (const id of ["U-nobody", "", "U-guest"]) expect(await memberByLineId(db, id)).toBeNull();
  });
});

describe("a book holds two people", () => {
  it("one owner and one partner, never a third person", async () => {
    await join(s.a.space.id, (await newUser("Partner")).id, "partner");
    const third = await newUser("Third");
    for (const role of ["owner", "partner", "guest", "Owner", ""]) {
      await expect(join(s.a.space.id, third.id, role)).rejects.toThrow();
    }
    expect(await db.coupleMember.count({ where: { coupleSpaceId: s.a.space.id } })).toBe(2);
  });

  it("only one of two people who join at the same moment gets the free place", async () => {
    const people = await Promise.all(["x", "y", "z"].map((n) => newUser(n)));
    const results = await Promise.allSettled(people.map((p) => join(s.a.space.id, p.id, "partner")));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("nobody can be in two books", async () => {
    await expect(join(s.b.space.id, s.a.user.id, "partner")).rejects.toThrow();
  });
});

describe("what a person leaves behind", () => {
  const photo = (uploadedById: string) =>
    db.mediaAsset.create({
      data: {
        coupleSpaceId: s.a.space.id, tripId: s.a.trip.id, uploadedById, storageKey: "k", thumbnailKey: "t",
        mimeType: "image/webp", sizeBytes: 1, width: 1, height: 1,
      },
    });

  it("deleting the person deletes what is private and only un-names what is shared", async () => {
    const partner = await newUser("Partner");
    await join(s.a.space.id, partner.id, "partner");
    await photo(partner.id);
    await db.aiMemory.create({ data: { userId: partner.id, memoryEntryId: s.a.memory.id } });
    await recordAudit(db, { coupleSpaceId: s.a.space.id, userId: partner.id, action: "trip.delete", resource: { type: "trip", id: "t1" } });

    await db.user.delete({ where: { id: partner.id } });

    expect(await db.aiMemory.count()).toBe(0);
    expect(await db.mediaAsset.findMany({ select: { uploadedById: true } })).toEqual([{ uploadedById: null }]);
    expect(await db.auditLog.findMany({ select: { userId: true, action: true, resourceType: true, resourceId: true } })).toEqual([
      { userId: null, action: "trip.delete", resourceType: "trip", resourceId: "t1" },
    ]);
  });

  it("deleting a memory takes the chatbot's permission with it", async () => {
    await db.aiMemory.create({ data: { userId: s.a.user.id, memoryEntryId: s.a.memory.id } });
    await db.memoryEntry.delete({ where: { id: s.a.memory.id } });
    expect(await db.aiMemory.count()).toBe(0);
  });

  it("deleting the book deletes its audit log and its invites", async () => {
    await recordAudit(db, { coupleSpaceId: s.a.space.id, userId: s.a.user.id, action: "auth.login" });
    await db.invite.create({ data: { coupleSpaceId: s.a.space.id, codeHash: "h", role: "partner", expiresAt: new Date() } });
    await db.coupleSpace.delete({ where: { id: s.a.space.id } });
    expect([await db.auditLog.count(), await db.invite.count()]).toEqual([0, 0]);
  });
});
