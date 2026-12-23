// Invite codes: how they look, and that each lets exactly one person in.
import { beforeEach, describe, expect, it } from "vitest";
import { memberByUserId, type CurrentUser } from "@/features/auth/members";
import { bookPeopleFor, cancelInviteFor, hashCode, invitePartner, newCode, openBook, redeemInvite } from "@/features/invite/core";
import { resetDb, seedTwoCouples, testDb } from "./support/db";
import { lineId } from "./support/line";

const db = testDb();
const DAY = 24 * 60 * 60 * 1000;
let alex: CurrentUser; // alone in a book
let other: CurrentUser; // alone in another one

beforeEach(async () => {
  await resetDb(db);
  const s = await seedTwoCouples(db);
  alex = (await memberByUserId(db, s.a.user.id))!;
  other = (await memberByUserId(db, s.b.user.id))!;
});

const person = (n: number, name = `Person ${n}`) => ({ lineUserId: lineId(n), name });
const code = async () => (await invitePartner(db, alex))!.code;
const lifetime = (expiresAt: Date) => Math.round((expiresAt.getTime() - Date.now()) / DAY);

describe("a code", () => {
  it("has twelve characters without look-alikes, and is new every time", () => {
    const codes = Array.from({ length: 500 }, newCode);
    for (const c of codes) expect(c).toMatch(/^[2-9A-HJKMNP-Z]{4}(-[2-9A-HJKMNP-Z]{4}){2}$/);
    expect(new Set(codes).size).toBe(500);
    expect(new Set(codes.join("").replaceAll("-", "")).size).toBe(31); // all characters are used
  });

  it("may be typed in any case, with or without dashes", () => {
    const hash = hashCode("ABCD-EFGH-2345");
    for (const typed of ["abcd-efgh-2345", "ABCDEFGH2345", " abcd efgh 2345 ", "Abcd–Efgh–2345"]) expect(hashCode(typed)).toBe(hash);
    for (const typed of ["ABCD-EFGH-2346", "ABCD-EFGH", ""]) expect(hashCode(typed)).not.toBe(hash);
  });

  it("is stored only as a hash", async () => {
    const secret = await code();
    const stored = JSON.stringify(await db.invite.findMany());
    expect(stored).toContain(hashCode(secret));
    expect(stored).not.toContain(secret);
    expect(stored).not.toContain(secret.replaceAll("-", ""));
  });
});

describe("inviting the partner", () => {
  it("makes one code for seven days, and a new code replaces the old one", async () => {
    const first = (await invitePartner(db, alex))!;
    expect(lifetime(first.expiresAt)).toBe(7);
    const second = (await invitePartner(db, alex))!;
    expect(await db.invite.count()).toBe(1);
    expect(await redeemInvite(db, first.code, person(1))).toBeNull();
    expect(await redeemInvite(db, second.code, person(1))).not.toBeNull();
    const log = await db.auditLog.findMany({ select: { action: true, userId: true, resourceId: true }, orderBy: { createdAt: "asc" } });
    expect(log.slice(0, 2)).toEqual([1, 2].map(() => ({ action: "invite.create", userId: alex.id, resourceId: null })));
    expect(log.map((l) => l.action)).toEqual(["invite.create", "invite.create", "member.join"]);
  });

  it("can be cancelled, without touching another book's code", async () => {
    const mine = await code();
    const theirs = (await invitePartner(db, other))!.code;
    expect((await bookPeopleFor(db, alex.coupleSpaceId)).inviteWaiting).toBe(true);
    await cancelInviteFor(db, alex.coupleSpaceId);
    expect(await bookPeopleFor(db, alex.coupleSpaceId)).toEqual({ names: ["User A"], inviteWaiting: false });
    expect(await redeemInvite(db, mine, person(1))).toBeNull();
    expect((await redeemInvite(db, theirs, person(1)))?.coupleSpaceId).toBe(other.coupleSpaceId);
  });

  it("is not possible with two people in the book", async () => {
    await redeemInvite(db, await code(), person(1, "Mali"));
    expect(await bookPeopleFor(db, alex.coupleSpaceId)).toEqual({ names: ["User A", "Mali"], inviteWaiting: false });
    expect(await invitePartner(db, alex)).toBeNull();
  });
});

describe("using a code", () => {
  it("creates the person and the membership", async () => {
    const joined = await redeemInvite(db, (await code()).toLowerCase(), person(1, "  มะลิ  "));
    expect(joined).toEqual({ id: expect.any(String), displayName: "มะลิ", coupleSpaceId: alex.coupleSpaceId });
    const user = await db.user.findUniqueOrThrow({ where: { lineUserId: lineId(1) }, include: { memberships: true } });
    expect(user).toMatchObject({ id: joined!.id, avatarUrl: null, memberships: [{ role: "partner" }] });
    expect(await db.auditLog.count({ where: { action: "member.join", userId: joined!.id } })).toBe(1);
  });

  it("shortens a very long name without cutting a character in half", async () => {
    const joined = await redeemInvite(db, await code(), person(1, "🌸".repeat(100)));
    expect(joined?.displayName).toBe("🌸".repeat(40));
  });

  it("works once", async () => {
    const secret = await code();
    expect(await redeemInvite(db, secret, person(1))).not.toBeNull();
    expect(await redeemInvite(db, secret, person(2))).toBeNull();
    expect(await db.user.count({ where: { lineUserId: lineId(2) } })).toBe(0);
  });

  it("works for exactly one of several people at the same moment", async () => {
    const secret = await code();
    const results = await Promise.all([1, 2, 3, 4].map((n) => redeemInvite(db, secret, person(n))));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await db.user.count({ where: { lineUserId: { not: null } } })).toBe(1);
    expect(await db.coupleMember.count({ where: { coupleSpaceId: alex.coupleSpaceId } })).toBe(2);
  });

  it("does nothing for a wrong or an expired code", async () => {
    const secret = await code();
    await db.invite.updateMany({ data: { expiresAt: new Date(Date.now() - 1) } });
    for (const typed of [secret, newCode(), "", "%"]) expect(await redeemInvite(db, typed, person(1))).toBeNull();
    expect(await db.user.count({ where: { lineUserId: lineId(1) } })).toBe(0);
  });

  it("never lets in a third person, and stores nothing about them", async () => {
    const secret = await code();
    const partner = await db.user.create({ data: { displayName: "Partner" } });
    await db.coupleMember.create({ data: { coupleSpaceId: alex.coupleSpaceId, userId: partner.id, role: "partner" } });
    expect(await redeemInvite(db, secret, person(3))).toBeNull();
    expect(await db.user.count({ where: { lineUserId: lineId(3) } })).toBe(0);
    expect(await db.coupleMember.count({ where: { coupleSpaceId: alex.coupleSpaceId } })).toBe(2);
  });
});

describe("opening the book (npm run book:create)", () => {
  beforeEach(() => resetDb(db));

  it("makes a book without people; the owner code works for a day and makes its user the owner", async () => {
    const { code: secret, expiresAt } = (await openBook(db, "Our trips"))!;
    expect(lifetime(expiresAt)).toBe(1);
    expect(await db.coupleSpace.findMany({ select: { name: true, ownerId: true } })).toEqual([{ name: "Our trips", ownerId: null }]);

    const owner = (await redeemInvite(db, secret, person(1)))!;
    expect(await db.coupleSpace.findFirst()).toMatchObject({ id: owner.coupleSpaceId, ownerId: owner.id });
    expect(await db.coupleMember.findFirst()).toMatchObject({ userId: owner.id, role: "owner" });

    const partner = (await redeemInvite(db, (await invitePartner(db, owner))!.code, person(2)))!;
    expect(await db.coupleSpace.findFirst()).toMatchObject({ ownerId: owner.id });
    expect((await bookPeopleFor(db, partner.coupleSpaceId)).names).toEqual(["Person 1", "Person 2"]);
  });

  it("replaces the code as long as nobody has joined", async () => {
    const first = (await openBook(db, "Our trps"))!;
    const second = (await openBook(db, "Our trips"))!;
    expect(await db.coupleSpace.findMany({ select: { name: true } })).toEqual([{ name: "Our trips" }]);
    expect(await redeemInvite(db, first.code, person(1))).toBeNull();
    expect(await redeemInvite(db, second.code, person(1))).not.toBeNull();
  });

  it("refuses once somebody has joined", async () => {
    await redeemInvite(db, (await openBook(db, "Our trips"))!.code, person(1));
    expect(await openBook(db, "Another book")).toBeNull();
    expect(await db.coupleSpace.count()).toBe(1);
  });
});
