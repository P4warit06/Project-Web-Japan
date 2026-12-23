// Invite codes: how they look, that each is for exactly one person, and that the partner gets in only
// after the inviter has said "yes".
import { beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "@/features/audit/core";
import type { CurrentUser } from "@/features/auth/members";
import {
  bookPeopleFor, cancelInviteFor, confirmPartner, declineJoin, hashCode, invitePartner, isWaitingForYes, newCode, openBook, redeemInvite,
} from "@/features/invite/core";
import { displayNameFrom } from "@/features/invite/name";
import { leaveBookFor } from "@/features/privacy/core";
import { addPartner, resetDb, seedTwoCouples, testDb } from "./support/db";
import { lineId } from "./support/line";

const db = testDb();
const DAY = 24 * 60 * 60 * 1000;
let alex: Actor; // alone in a book
let other: Actor; // alone in another one

beforeEach(async () => {
  await resetDb(db);
  const s = await seedTwoCouples(db);
  alex = { userId: s.a.user.id, coupleSpaceId: s.a.space.id };
  other = { userId: s.b.user.id, coupleSpaceId: s.b.space.id };
});

const person = (n: number, name = `Person ${n}`) => ({ lineUserId: lineId(n), name });
const code = async () => (await invitePartner(db, alex))!.code;
/** Somebody enters the code; gives the id of the request. */
const ask = async (n: number, name?: string) => {
  expect(await redeemInvite(db, await code(), person(n, name))).toBe("asked");
  return (await people()).joinRequest!.id;
};
const people = () => bookPeopleFor(db, alex.coupleSpaceId);
const lifetime = (expiresAt: Date) => Math.round((expiresAt.getTime() - Date.now()) / DAY);
const accounts = (n: number) => db.user.count({ where: { lineUserId: lineId(n) } });
const members = () => db.coupleMember.count({ where: { coupleSpaceId: alex.coupleSpaceId } });
const actions = async () => (await db.auditLog.findMany({ select: { action: true }, orderBy: { createdAt: "asc" } })).map((l) => l.action);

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
    expect(await redeemInvite(db, second.code, person(1))).toBe("asked");
    expect(await actions()).toEqual(["invite.create", "invite.create"]);
  });

  it("can be cancelled, without touching another book's code", async () => {
    const mine = await code();
    const theirs = (await invitePartner(db, other))!.code;
    expect((await people()).inviteWaiting).toBe(true);
    await db.invite.updateMany({ where: { coupleSpaceId: alex.coupleSpaceId }, data: { usedAt: new Date() } });
    expect((await people()).inviteWaiting).toBe(false); // used before there were requests
    await cancelInviteFor(db, alex.coupleSpaceId);
    expect(await people()).toMatchObject({ names: ["User A"], inviteWaiting: false, joinRequest: null });
    expect(await redeemInvite(db, mine, person(1))).toBeNull();
    expect(await redeemInvite(db, theirs, person(1))).toBe("asked");
  });

  it("is not possible with two people in the book, nor for somebody who is not in it", async () => {
    expect(await invitePartner(db, { ...alex, userId: other.userId })).toBeNull();
    await addPartner(db, alex.coupleSpaceId);
    expect(await invitePartner(db, alex)).toBeNull();
    expect(await db.invite.count()).toBe(0);
  });
});

describe("entering the partner's code", () => {
  it("does not let anybody in: it only asks the inviter", async () => {
    expect(await redeemInvite(db, (await code()).toLowerCase(), person(1, "  มะลิ  "))).toBe("asked");
    expect(await people()).toMatchObject({ names: ["User A"], inviteWaiting: false, joinRequest: { name: "มะลิ" } });
    expect([await isWaitingForYes(db, lineId(1)), await isWaitingForYes(db, lineId(2))]).toEqual([true, false]);
    expect([await accounts(1), await members()]).toEqual([0, 1]);
    expect(await actions()).toEqual(["invite.create"]);
  });

  it("uses the code up", async () => {
    const secret = await code();
    expect(await redeemInvite(db, secret, person(1))).toBe("asked");
    expect(await redeemInvite(db, secret, person(2))).toBeNull();
    expect((await people()).joinRequest?.name).toBe("Person 1");
  });

  it("counts for exactly one of several people at the same moment", async () => {
    const secret = await code();
    const results = await Promise.all([1, 2, 3, 4].map((n) => redeemInvite(db, secret, person(n))));
    expect(results.filter((r) => r === "asked")).toHaveLength(1);
    expect((await people()).joinRequest?.name).toBe(`Person ${results.indexOf("asked") + 1}`);
  });

  it("does nothing for a wrong or an expired code, or when the book is full", async () => {
    const secret = await code();
    await db.invite.updateMany({ data: { expiresAt: new Date(Date.now() - 1) } });
    for (const typed of [secret, newCode(), "", "%"]) expect(await redeemInvite(db, typed, person(1))).toBeNull();
    await db.invite.updateMany({ data: { expiresAt: new Date(Date.now() + DAY) } });
    await addPartner(db, alex.coupleSpaceId);
    expect(await redeemInvite(db, secret, person(1))).toBeNull();
    expect(JSON.stringify(await db.invite.findMany())).not.toContain(lineId(1));
  });
});

describe("the answer to a request", () => {
  it("yes: account, membership and audit line, and the invite is gone", async () => {
    expect(await confirmPartner(db, alex, await ask(1, "Mali"))).toBe(true);
    const user = await db.user.findUniqueOrThrow({ where: { lineUserId: lineId(1) }, include: { memberships: true } });
    expect(user).toMatchObject({ displayName: "Mali", avatarUrl: null, memberships: [{ role: "partner", coupleSpaceId: alex.coupleSpaceId }] });
    expect(await db.auditLog.count({ where: { action: "member.join", userId: user.id } })).toBe(1);
    expect(await people()).toMatchObject({ names: ["User A", "Mali"], joinRequest: null, inviteWaiting: false });
    expect([await db.invite.count(), await isWaitingForYes(db, lineId(1))]).toEqual([0, false]);
  });

  it("no, cancelling, a new code: nothing about the person is left", async () => {
    const ways = [
      (id: string) => declineJoin(db, alex.coupleSpaceId, id),
      () => cancelInviteFor(db, alex.coupleSpaceId),
      () => invitePartner(db, alex),
    ];
    for (const no of ways) {
      const id = await ask(1);
      expect(await no(id)).not.toBe(false);
      expect(await isWaitingForYes(db, lineId(1))).toBe(false);
      expect(JSON.stringify(await db.invite.findMany())).not.toContain(lineId(1));
      expect(await confirmPartner(db, alex, id)).toBe(false);
      expect([await accounts(1), await members()]).toEqual([0, 1]);
    }
  });

  it("an old page can say neither yes nor no to somebody else who has asked since", async () => {
    const first = await ask(1);
    const second = await ask(2, "Stranger");
    expect(await confirmPartner(db, alex, first)).toBe(false);
    expect(await declineJoin(db, alex.coupleSpaceId, first)).toBe(false);
    expect(await members()).toBe(1);
    expect((await people()).joinRequest).toEqual({ id: second, name: "Stranger" });
  });

  it("only the person in that book can say yes, and only to a request", async () => {
    const id = await ask(1);
    for (const actor of [other, { ...alex, userId: other.userId }, { ...other, userId: alex.userId }]) {
      expect(await confirmPartner(db, actor, id)).toBe(false);
    }
    expect(await declineJoin(db, other.coupleSpaceId, id)).toBe(false);
    expect(await db.invite.count()).toBe(1);
    await code(); // a code that nobody has entered yet
    expect(await confirmPartner(db, alex, (await db.invite.findFirstOrThrow()).id)).toBe(false);
    expect(await members()).toBe(1);
  });

  it("a request ends seven days after the code was made, and the next invite cleans it up", async () => {
    const id = await ask(1);
    expect(lifetime((await db.invite.findFirstOrThrow()).expiresAt)).toBe(7);
    await db.invite.updateMany({ data: { expiresAt: new Date(Date.now() - 1) } });
    expect([(await people()).joinRequest, await isWaitingForYes(db, lineId(1)), await confirmPartner(db, alex, id)]).toEqual([null, false, false]);
    await code();
    expect(JSON.stringify(await db.invite.findMany())).not.toContain(lineId(1));
  });

  it("yes twice at the same moment is one yes", async () => {
    const id = await ask(1);
    const answers = await Promise.all([1, 2, 3].map(() => confirmPartner(db, alex, id)));
    expect(answers.filter(Boolean)).toHaveLength(1);
    expect(await members()).toBe(2);
  });

  it("yes and no at the same moment: one of them counts, never half of each", async () => {
    for (let round = 0; round < 10; round++) {
      const id = await ask(1);
      const [yes, no] = await Promise.all([confirmPartner(db, alex, id), declineJoin(db, alex.coupleSpaceId, id)]);
      expect(yes).not.toBe(no); // the page of the one who was too late says "this request does not exist any more"
      expect([await accounts(1), await members(), await db.invite.count()]).toEqual(yes ? [1, 2, 0] : [0, 1, 0]);
      await db.user.deleteMany({ where: { lineUserId: lineId(1) } });
    }
  });

  it("yes while the invite is being cancelled: all or nothing", async () => {
    for (let round = 0; round < 10; round++) {
      const id = await ask(1);
      const [yes] = await Promise.all([confirmPartner(db, alex, id), cancelInviteFor(db, alex.coupleSpaceId)]);
      expect([await accounts(1), await members(), await db.invite.count()]).toEqual(yes ? [1, 2, 0] : [0, 1, 0]);
      await db.user.deleteMany({ where: { lineUserId: lineId(1) } });
    }
  });

  it("yes does nothing when the book is already full", async () => {
    const id = await ask(1);
    await addPartner(db, alex.coupleSpaceId);
    expect(await confirmPartner(db, alex, id)).toBe(false);
    expect([await accounts(1), await members()]).toEqual([0, 2]);
  });
});

describe("somebody has left", () => {
  it("the one who stays is told, and the other needs a new code and a new yes", async () => {
    expect(await people()).toMatchObject({ partnerLeft: false, partnerLeftRecently: false });
    await confirmPartner(db, alex, await ask(1));
    const partner = await db.user.findUniqueOrThrow({ where: { lineUserId: lineId(1) } });
    await leaveBookFor(db, { ...alex, userId: partner.id }, { alone: false, deleteMyPhotos: false });
    expect(await people()).toMatchObject({ names: ["User A"], partnerLeft: true, partnerLeftRecently: true });

    await db.auditLog.updateMany({ where: { action: "member.leave" }, data: { createdAt: new Date(Date.now() - 3 * DAY - 1000) } });
    await db.auditLog.updateMany({ where: { action: "member.join" }, data: { createdAt: new Date(Date.now() - 4 * DAY) } });
    expect(await people()).toMatchObject({ partnerLeft: true, partnerLeftRecently: false });

    expect(await isWaitingForYes(db, lineId(1))).toBe(false);
    expect(await confirmPartner(db, alex, await ask(1))).toBe(true);
    expect(await people()).toMatchObject({ partnerLeft: false, partnerLeftRecently: false });
  });

  // Both lock the book first. Before that, joining and leaving could wait for each other for ever.
  it.each([
    ["entering a code", async (id: string, secret: string) => redeemInvite(db, secret, person(2)).then(() => id)],
    ["saying yes", async (id: string) => confirmPartner(db, alex, id)],
    ["a new code", async () => invitePartner(db, alex)],
    ["cancelling", async () => cancelInviteFor(db, alex.coupleSpaceId)],
  ])("%s while the last person leaves: no deadlock, and nothing is left behind", async (what, join) => {
    for (let round = 0; round < 12; round++) {
      await resetDb(db);
      const { a } = await seedTwoCouples(db);
      alex = { userId: a.user.id, coupleSpaceId: a.space.id };
      const secret = await code();
      const id = (await db.invite.findFirstOrThrow()).id;
      if (what === "saying yes") await redeemInvite(db, secret, person(2));
      const pause = new Promise((r) => setTimeout(r, round % 6));
      const [, left] = await Promise.all([join(id, secret), pause.then(() => leaveBookFor(db, alex, { alone: true, deleteMyPhotos: false }))]);
      const books = await db.coupleSpace.count({ where: { id: alex.coupleSpaceId } });
      // "changed": the partner was let in a moment earlier, so leaving would mean something else now.
      expect([left, books, await accounts(2)]).toEqual(left === "changed" ? ["changed", 1, 1] : ["book-deleted", 0, 0]);
    }
  });
});

describe("opening the book (npm run book:create)", () => {
  beforeEach(() => resetDb(db));

  it("makes a book without people; the owner code works for a day and lets its user in at once, as the owner", async () => {
    const { code: secret, expiresAt } = (await openBook(db, "Our trips"))!;
    expect(lifetime(expiresAt)).toBe(1);
    expect(await db.coupleSpace.findMany({ select: { name: true, ownerId: true } })).toEqual([{ name: "Our trips", ownerId: null }]);

    const owner = (await redeemInvite(db, secret, person(1))) as CurrentUser;
    expect(owner).toEqual({ id: expect.any(String), displayName: "Person 1", coupleSpaceId: expect.any(String) });
    expect(await db.coupleSpace.findFirst()).toMatchObject({ id: owner.coupleSpaceId, ownerId: owner.id });
    expect(await db.coupleMember.findFirst()).toMatchObject({ userId: owner.id, role: "owner" });

    alex = { userId: owner.id, coupleSpaceId: owner.coupleSpaceId };
    await confirmPartner(db, alex, await ask(2));
    expect(await db.coupleSpace.findFirst()).toMatchObject({ ownerId: owner.id });
    expect((await people()).names).toEqual(["Person 1", "Person 2"]);
  });

  it("the owner code lets in exactly one of several people at the same moment", async () => {
    const { code: secret } = (await openBook(db, "Our trips"))!;
    const results = await Promise.all([1, 2, 3].map((n) => redeemInvite(db, secret, person(n))));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect([await db.user.count(), await db.coupleMember.count()]).toEqual([1, 1]);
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

describe("the name from LINE", () => {
  it("stays as it is, only trimmed and shortened without cutting a character in half", () => {
    for (const name of ["Mali", "มะลิ", "愛", "🌸", "♥", "👩‍👧", "O'Neil-Smith 2"]) expect(displayNameFrom(` ${name}\u3000`)).toBe(name);
    expect(displayNameFrom("🌸".repeat(100))).toBe("🌸".repeat(40));
  });

  it("is replaced when there is nothing to see in it", () => {
    const invisible = ["", " ", "\u3000", "\u200B", "\u3164", "\u2800", "\u115F\u1160", "\uFFA0", "\u00AD", "\u2060\uFEFF", "\u200D \u200C", "\u0301", "\n\t", "\u{E0041}", "\u3164".repeat(60) + "x"];
    for (const name of invisible) expect(displayNameFrom(name), JSON.stringify(name)).toBe("LINE user");
  });

  it("cannot turn the text around it upside down", () => {
    expect(displayNameFrom("Mali\u202Eevil\nLINE says yes")).toBe("Mali evil LINE says yes");
  });
});
