// Leaving the book alone, and deleting it together: who may do what, and what is gone afterwards.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { recordAudit, type Actor } from "@/features/audit/core";
import { memberBySession } from "@/features/auth/members";
import { bringBackFor } from "@/features/bin/core";
import { createMediaFor, deleteMediaFor, listMediaFor, setPhotoHeartsFor } from "@/features/media/core";
import { deleteMarkedFiles } from "@/features/media/files";
import {
  agreeToBookDeletionFor,
  cancelBookDeletionFor,
  getBookStateFor,
  leaveBookFor,
  requestBookDeletionFor,
  wasDeclinedFor,
} from "@/features/privacy/core";
import { listWishesFor } from "@/features/wishes/core";
import { addPartner, resetDb, seedTwoCouples, testDb } from "./support/db";
import { makeJpeg } from "./support/images";
import { TestStorage } from "./support/storage";

const db = testDb();
let dir: string;
let storage: TestStorage;
let s: Awaited<ReturnType<typeof seedTwoCouples>>;
let owner: Actor;
let partner: Actor;
let stranger: Actor;

beforeEach(async () => {
  await resetDb(db);
  s = await seedTwoCouples(db);
  dir = await mkdtemp(join(tmpdir(), "mt-leaving-"));
  storage = new TestStorage(dir);
  const { id: coupleSpaceId } = s.a.space;
  owner = { coupleSpaceId, userId: s.a.user.id };
  partner = { coupleSpaceId, userId: (await addPartner(db, coupleSpaceId)).id };
  stranger = { coupleSpaceId: s.b.space.id, userId: s.b.user.id };
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const STAYS = { alone: false, deleteMyPhotos: false };
const ALONE = { alone: true, deleteMyPhotos: false };

const upload = async (actor: Actor, tripId = s.a.trip.id) =>
  createMediaFor(db, storage, actor, { tripId, memoryId: null, file: await makeJpeg(64, 48) });
const chat = (actor: Actor, content: string) =>
  db.chatSession.create({ data: { ...actor, messages: { create: { role: "user", content } } } });
/** One that waits and one that was opened, in both directions. */
const fourLetters = () => {
  const day = new Date("2020-01-01");
  const both = [[owner, partner], [partner, owner]] as const;
  return db.letter.createMany({
    data: both.flatMap(([from, to]) => [null, day].map((openedAt) => ({
      coupleSpaceId: from.coupleSpaceId, authorId: from.userId, recipientId: to.userId, content: "c", writtenOn: day, opensOn: day, opensAt: day, openedAt,
    }))),
  });
};
const members = () => db.coupleMember.findMany({ where: { coupleSpaceId: owner.coupleSpaceId }, select: { userId: true, role: true } });
const actions = async () => (await db.auditLog.findMany({ orderBy: { createdAt: "asc" } })).map((line) => [line.action, line.userId]);
const bookOf = (actor: Actor) => db.coupleSpace.findUnique({ where: { id: actor.coupleSpaceId } });
/** How many rows of the first book are left, over all tables that can hold any. */
const rowsLeft = async () => {
  const { coupleSpaceId } = owner;
  const counts = await Promise.all([
    db.coupleSpace.count({ where: { id: coupleSpaceId } }),
    db.user.count({ where: { id: { in: [owner.userId, partner.userId] } } }),
    db.trip.count({ where: { coupleSpaceId } }),
    db.place.count({ where: { id: s.a.place.id } }),
    db.memoryEntry.count({ where: { id: s.a.memory.id } }),
    db.tag.count({ where: { coupleSpaceId } }),
    db.mediaAsset.count({ where: { coupleSpaceId } }),
    db.chatSession.count({ where: { coupleSpaceId } }),
    db.invite.count({ where: { coupleSpaceId } }),
    db.auditLog.count({ where: { coupleSpaceId } }),
    db.payback.count({ where: { tripId: s.a.trip.id } }),
    db.wish.count({ where: { coupleSpaceId } }),
    db.wishHeart.count({ where: { userId: { in: [owner.userId, partner.userId] } } }),
    db.photoHeart.count({ where: { userId: { in: [owner.userId, partner.userId] } } }),
    db.binPhotoHeart.count({ where: { userId: { in: [owner.userId, partner.userId] } } }),
    db.letter.count({ where: { coupleSpaceId } }),
  ]);
  return counts.reduce((sum, n) => sum + n, 0);
};

describe("leaving", () => {
  it("deletes what is mine alone and keeps what is ours", async () => {
    await db.user.update({ where: { id: partner.userId }, data: { lineUserId: "U-sam" } });
    await Promise.all([chat(owner, "owner's words"), chat(partner, "partner's words")]);
    await db.aiMemory.create({ data: { userId: partner.userId, memoryEntryId: s.a.memory.id } });
    await upload(partner);
    await recordAudit(db, { ...partner, action: "auth.login" });

    expect(await leaveBookFor(db, partner, STAYS)).toBe("left");

    expect(await db.user.findUnique({ where: { id: partner.userId } })).toBeNull();
    expect(await db.user.count({ where: { lineUserId: "U-sam" } })).toBe(0);
    expect(await db.aiMemory.count()).toBe(0);
    expect(await db.chatMessage.findMany({ select: { content: true } })).toEqual([{ content: "owner's words" }]);
    expect(await members()).toEqual([{ userId: owner.userId, role: "owner" }]);
    expect(await db.trip.count({ where: { coupleSpaceId: owner.coupleSpaceId } })).toBe(1);
    expect(await db.mediaAsset.findMany({ select: { uploadedById: true } })).toEqual([{ uploadedById: null }]);
    expect(await actions()).toEqual([["auth.login", null], ["member.leave", null]]);
  });

  it("keeps the wishes, without the name and without the hearts of who has left", async () => {
    const wish = (actor: Actor, name: string) =>
      db.wish.create({ data: { coupleSpaceId: actor.coupleSpaceId, addedById: actor.userId, name, hearts: { create: [{ userId: owner.userId }, { userId: partner.userId }] } } });
    await wish(partner, "Teshima");
    await wish(owner, "Arita");
    expect(await leaveBookFor(db, partner, STAYS)).toBe("left");
    const mine = { id: owner.userId, name: "User A" };
    expect(await listWishesFor(db, owner.coupleSpaceId)).toMatchObject([
      { name: "Arita", addedBy: mine, hearts: [mine] },
      { name: "Teshima", addedBy: null, hearts: [mine] },
    ]);
  });

  it("takes the hearts on photos along, also in the bin, and leaves those of the other one", async () => {
    const [kept, binned] = [await upload(owner), await upload(partner)].map(({ id }) => id);
    for (const actor of [owner, partner]) expect(await setPhotoHeartsFor(db, actor, [kept, binned], true)).toBe(2);
    const entryId = (await deleteMediaFor(db, owner, binned))!;
    expect(await leaveBookFor(db, partner, STAYS)).toBe("left");
    expect(await bringBackFor(db, owner, entryId)).toBeNull();
    const mine = [{ id: owner.userId, name: "User A" }];
    expect((await listMediaFor(db, owner)).items.map(({ id, hearts }) => [id, hearts]).sort()).toEqual([[kept, mine], [binned, mine]].sort());
  });

  it("makes the partner the owner when the owner leaves", async () => {
    expect(await leaveBookFor(db, owner, STAYS)).toBe("left");
    expect(await members()).toEqual([{ userId: partner.userId, role: "owner" }]);
    expect((await bookOf(owner))?.ownerId).toBe(partner.userId);
  });

  it("deletes the photos I added if I want that, rows and files, and no others", async () => {
    const [, , theirs] = [await upload(partner), await upload(partner), await upload(owner)];
    expect(await leaveBookFor(db, partner, { alone: false, deleteMyPhotos: true })).toBe("left");
    await deleteMarkedFiles(db, storage);
    expect(await db.mediaAsset.findMany({ select: { id: true } })).toEqual([{ id: theirs.id }]);
    expect(await storage.files()).toHaveLength(2);
  });

  it("deletes the whole book when nobody else is there, and nothing of another book", async () => {
    await Promise.all([upload(owner), fourLetters()]);
    await leaveBookFor(db, partner, STAYS);
    const other = await upload(stranger, s.b.trip.id);
    expect(await leaveBookFor(db, owner, ALONE)).toBe("book-deleted");
    await deleteMarkedFiles(db, storage);
    expect(await rowsLeft()).toBe(0);
    expect(await db.mediaAsset.findMany({ select: { id: true } })).toEqual([{ id: other.id }]);
    expect(await storage.files()).toHaveLength(2);
  });

  it("does nothing when the page promised something else than what would happen now", async () => {
    const before = await rowsLeft();
    expect(await leaveBookFor(db, owner, ALONE)).toBe("changed"); // a partner has joined since
    expect(await rowsLeft()).toBe(before);
    await leaveBookFor(db, partner, STAYS);
    expect(await leaveBookFor(db, owner, STAYS)).toBe("changed"); // the partner has left since
    expect(await members()).toHaveLength(1);
  });

  it("both leaving at the same moment: one leaves, the other is asked again", async () => {
    const results = await Promise.all([leaveBookFor(db, owner, STAYS), leaveBookFor(db, partner, STAYS)]);
    expect(results.sort()).toEqual(["changed", "left"]);
    const [left] = await members();
    expect(left.role).toBe("owner");
    expect((await bookOf(owner))?.ownerId).toBe(left.userId);
  });

  it("tapping twice leaves once", async () => {
    const results = await Promise.all([1, 2, 3].map(() => leaveBookFor(db, partner, STAYS)));
    expect(results).toEqual(["left", "left", "left"]);
    expect(await actions()).toEqual([["member.leave", null]]);
    expect(await members()).toHaveLength(1);
  });

  it("cancels open invites, so that nobody comes back with an old code", async () => {
    await db.invite.create({ data: { coupleSpaceId: owner.coupleSpaceId, codeHash: "h", role: "partner", expiresAt: new Date(Date.now() + 1e6) } });
    await leaveBookFor(db, partner, STAYS);
    expect(await db.invite.count()).toBe(0);
  });
});

describe("deleting the book needs both", () => {
  it("one asks, the other agrees: everything is gone, for both, and only in this book", async () => {
    await Promise.all([chat(owner, "a"), chat(partner, "b"), upload(owner), upload(partner), fourLetters()]);
    await db.payback.create({ data: { tripId: s.a.trip.id, fromId: partner.userId, currency: "JPY", amount: 1 } });
    await upload(stranger, s.b.trip.id);
    await requestBookDeletionFor(db, owner);
    expect((await getBookStateFor(db, owner)).deletionRequest).toMatchObject({ mine: true });
    expect(await getBookStateFor(db, partner)).toMatchObject({ partnerName: "User A", deletionRequest: { mine: false } });
    expect(await rowsLeft()).toBeGreaterThan(9); // asking deletes nothing

    expect(await agreeToBookDeletionFor(db, partner)).toBe("book-deleted");
    await deleteMarkedFiles(db, storage);
    expect(await rowsLeft()).toBe(0);
    expect(await storage.files()).toHaveLength(2);
    // Both sessions end by themselves: a session only counts for a member of a book.
    expect([await memberBySession(db, { userId: owner.userId, version: 0 }), await memberBySession(db, { userId: partner.userId, version: 0 })]).toEqual([null, null]);
    expect(await memberBySession(db, { userId: stranger.userId, version: 0 })).not.toBeNull();
  });

  it("nobody can agree to their own request", async () => {
    await requestBookDeletionFor(db, owner);
    expect(await agreeToBookDeletionFor(db, owner)).toBe("changed");
    await requestBookDeletionFor(db, owner); // asking twice does not help either
    expect(await agreeToBookDeletionFor(db, owner)).toBe("changed");
    expect(await bookOf(owner)).not.toBeNull();
  });

  it("two requests at the same moment are one request, not an agreement", async () => {
    await Promise.all([requestBookDeletionFor(db, owner), requestBookDeletionFor(db, partner)]);
    const askedBy = (await bookOf(owner))?.deletionRequestedById;
    const [asker, other] = askedBy === owner.userId ? [owner, partner] : [partner, owner];
    expect(await actions()).toEqual([["book.delete-request", asker.userId]]);
    expect(await agreeToBookDeletionFor(db, asker)).toBe("changed");
    expect(await agreeToBookDeletionFor(db, other)).toBe("book-deleted");
  });

  it("agreeing on an old page does nothing once the request is gone, or is one's own", async () => {
    expect(await agreeToBookDeletionFor(db, partner)).toBe("changed"); // never asked
    await requestBookDeletionFor(db, owner);
    await cancelBookDeletionFor(db, owner);
    expect(await agreeToBookDeletionFor(db, partner)).toBe("changed"); // taken back
    await requestBookDeletionFor(db, partner);
    expect(await agreeToBookDeletionFor(db, partner)).toBe("changed"); // now it is their own
    expect(await bookOf(owner)).not.toBeNull();
  });

  it("the one who asked hears for 7 days that the partner wants to keep the book, and nobody else", async () => {
    const declined = async () => [await wasDeclinedFor(db, owner), await wasDeclinedFor(db, partner), await wasDeclinedFor(db, stranger)];
    const nobody = [false, false, false];
    expect(await declined()).toEqual(nobody);
    await requestBookDeletionFor(db, owner);
    expect(await declined()).toEqual(nobody);
    await cancelBookDeletionFor(db, partner);
    expect(await declined()).toEqual([true, false, false]);
    const entries = { action: "book.delete-cancel", coupleSpaceId: owner.coupleSpaceId };
    const days = (n: number) => new Date(Date.now() - n * 24 * 60 * 60_000);
    await db.auditLog.updateMany({ where: { action: "book.delete-request" }, data: { createdAt: days(8) } });
    await db.auditLog.updateMany({ where: entries, data: { createdAt: days(6.9) } });
    expect(await declined()).toEqual([true, false, false]);
    await db.auditLog.updateMany({ where: entries, data: { createdAt: days(7.1) } });
    expect(await declined()).toEqual(nobody);

    await requestBookDeletionFor(db, owner); // asked again: that answer is old
    await cancelBookDeletionFor(db, owner); // and taken back: the partner has not answered
    expect(await declined()).toEqual(nobody);
  });

  it("whoever comes after a partner who has left is not blamed for the old answer", async () => {
    await requestBookDeletionFor(db, owner);
    await cancelBookDeletionFor(db, partner);
    await leaveBookFor(db, partner, STAYS);
    expect(await wasDeclinedFor(db, owner)).toBe(false);
  });

  it("taking back and declining both end the request, and the log says who did it", async () => {
    expect(await requestBookDeletionFor(db, owner)).toBe("asked");
    expect(await requestBookDeletionFor(db, partner)).toBe("changed"); // the owner was first
    expect(await cancelBookDeletionFor(db, owner)).toBe("taken-back");
    expect(await requestBookDeletionFor(db, owner)).toBe("asked");
    expect(await cancelBookDeletionFor(db, partner)).toBe("kept");
    expect(await cancelBookDeletionFor(db, partner)).toBe("changed"); // nothing to cancel: no line
    expect(await getBookStateFor(db, partner)).toMatchObject({ deletionRequest: null });
    expect(await actions()).toEqual([
      ["book.delete-request", owner.userId],
      ["book.delete-cancel", owner.userId],
      ["book.delete-request", owner.userId],
      ["book.delete-cancel", partner.userId],
    ]);
  });

  it("someone who joins later never meets an old request", async () => {
    for (const asker of ["stays", "leaves"] as const) {
      const [first] = await members();
      const stays = { ...owner, userId: first.userId };
      const leaves = { ...owner, userId: (await members())[1].userId };
      await requestBookDeletionFor(db, asker === "stays" ? stays : leaves);
      await leaveBookFor(db, leaves, STAYS);
      const newcomer = { ...owner, userId: (await addPartner(db, owner.coupleSpaceId, "New")).id };
      expect((await getBookStateFor(db, newcomer)).deletionRequest).toBeNull();
      expect(await agreeToBookDeletionFor(db, newcomer)).toBe("changed");
      expect(await agreeToBookDeletionFor(db, stays)).toBe("changed");
    }
  });

  it("is not offered to someone who is alone: they can simply leave", async () => {
    await requestBookDeletionFor(db, stranger);
    expect(await getBookStateFor(db, stranger)).toEqual({ partnerName: null, deletionRequest: null });
    expect(await agreeToBookDeletionFor(db, stranger)).toBe("changed");
  });

  it("agreeing and taking back at the same moment: one of them wins, never half of each", async () => {
    await requestBookDeletionFor(db, owner);
    const [result] = await Promise.all([agreeToBookDeletionFor(db, partner), cancelBookDeletionFor(db, owner)]);
    expect(await rowsLeft()).toBe(result === "book-deleted" ? 0 : 9);
  });

  it("tapping twice deletes once", async () => {
    await requestBookDeletionFor(db, owner);
    const results = await Promise.all([1, 2, 3].map(() => agreeToBookDeletionFor(db, partner)));
    expect(results).toEqual(["book-deleted", "book-deleted", "book-deleted"]);
  });

  it("an upload at the same moment leaves no file behind", async () => {
    await requestBookDeletionFor(db, owner);
    await Promise.allSettled([upload(owner), upload(partner), upload(owner), agreeToBookDeletionFor(db, partner)]);
    await db.fileDeletion.updateMany({ data: { createdAt: new Date() } });
    await deleteMarkedFiles(db, storage);
    expect([await rowsLeft(), await storage.files()]).toEqual([0, []]);
  });
});

describe("SECURITY: someone who is not in the book changes nothing in it", () => {
  it("not even with its id", async () => {
    const intruder = { coupleSpaceId: owner.coupleSpaceId, userId: stranger.userId };
    await fourLetters();
    await requestBookDeletionFor(db, intruder);
    expect((await bookOf(owner))?.deletionRequestedById).toBeNull();
    await requestBookDeletionFor(db, owner);
    await cancelBookDeletionFor(db, intruder);
    expect((await bookOf(owner))?.deletionRequestedById).toBe(owner.userId);
    expect(await agreeToBookDeletionFor(db, intruder)).toBe("changed");
    expect(await leaveBookFor(db, intruder, { alone: false, deleteMyPhotos: true })).toBe("left"); // of nothing
    expect(await members()).toHaveLength(2);
    expect(await db.user.count({ where: { id: stranger.userId } })).toBe(1);
    expect(await db.letter.count()).toBe(4);
  });
});
