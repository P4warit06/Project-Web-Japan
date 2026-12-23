// Invite codes: the only way into a book. One code is for one person, once. The first person of a new
// book is in as soon as they enter theirs. The second one has to wait until the first has said "yes, that
// is my partner": a code can end up in the wrong hands, and whoever is in sees everything.
//
// Every transaction here locks the book first, like leaving and deleting it do (features/privacy/core.ts).
// Two decisions made at the same moment are then taken one after the other, and never wait for each other.
// (No "server-only" here: scripts/book/create.ts uses this file too.)
import { createHash, randomInt } from "node:crypto";
import { Prisma } from "@/app/generated/prisma/client";
import { recordAudit, type Actor } from "@/features/audit/core";
import type { CurrentUser } from "@/features/auth/members";
import type { Db } from "@/lib/db-client";
import { holdBookAlone } from "@/lib/db-lock";
import { displayNameFrom } from "./name";
import type { BookPeople, NewInvite } from "./types";

type Tx = Prisma.TransactionClient;
/** The place a code gives: "owner" for the first person of a new book, "partner" for the second. */
type InviteRole = "owner" | "partner";
/** Someone LINE has vouched for: from a checked ID token, never from the browser. */
type Person = { lineUserId: string; name: string };

// No 0/O and no 1/I/L: people read a code aloud and type it on a phone.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const DAY_MS = 24 * 60 * 60 * 1000;
const LIFETIME_MS: Record<InviteRole, number> = { owner: DAY_MS, partner: 7 * DAY_MS };
/** How long the home page says that the other person has left. */
const LEFT_NOTICE_MS = 3 * DAY_MS;

/** Twelve random characters, shown as XXXX-XXXX-XXXX. */
export function newCode(): string {
  const group = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return [group(), group(), group()].join("-");
}

/** What the database keeps instead of the code. Capitals, dashes and spaces make no difference.
 *  A fast hash is enough: unlike a password, the code is random (31^12, about 59 bits) and short-lived. */
export function hashCode(code: string): string {
  const plain = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return createHash("sha256").update(plain).digest("hex");
}

/** Lets nobody else change the book until the transaction ends, and says who is in it now. */
async function lockBook(tx: Tx, coupleSpaceId: string): Promise<string[]> {
  await holdBookAlone(tx, coupleSpaceId);
  const members = await tx.coupleMember.findMany({ where: { coupleSpaceId }, select: { userId: true } });
  return members.map((member) => member.userId);
}

const isAlone = (members: string[], userId: string) => members.length === 1 && members[0] === userId;

/** Makes a code for one place in the book. Codes and requests from before are gone. */
async function replaceInvite(tx: Tx, coupleSpaceId: string, role: InviteRole): Promise<NewInvite> {
  const code = newCode();
  const expiresAt = new Date(Date.now() + LIFETIME_MS[role]);
  await tx.invite.deleteMany({ where: { coupleSpaceId } });
  await tx.invite.create({ data: { coupleSpaceId, role, codeHash: hashCode(code), expiresAt } });
  return { code, expiresAt };
}

/** A code for the second person, or null when the book is full. */
export async function invitePartner(db: Db, { coupleSpaceId, userId }: Actor): Promise<NewInvite | null> {
  return db.$transaction(async (tx) => {
    if (!isAlone(await lockBook(tx, coupleSpaceId), userId)) return null;
    await recordAudit(tx, { coupleSpaceId, userId, action: "invite.create" });
    return replaceInvite(tx, coupleSpaceId, "partner");
  });
}

/** Takes the code back, and with it the request of somebody who has entered it. */
export async function cancelInviteFor(db: Db, coupleSpaceId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    await lockBook(tx, coupleSpaceId);
    await tx.invite.deleteMany({ where: { coupleSpaceId } });
  });
}

/** Who is in the book (the owner first), who wants to join, and whether somebody has left. */
export async function bookPeopleFor(db: Db, coupleSpaceId: string): Promise<BookPeople> {
  const now = Date.now();
  const [members, invite, lastChange] = await Promise.all([
    db.coupleMember.findMany({
      where: { coupleSpaceId },
      orderBy: { role: "asc" },
      select: { user: { select: { displayName: true } } },
    }),
    db.invite.findFirst({
      where: { coupleSpaceId, expiresAt: { gt: new Date(now) } },
      select: { id: true, askedByName: true, usedAt: true },
    }),
    db.auditLog.findFirst({
      where: { coupleSpaceId, action: { in: ["member.join", "member.leave"] } },
      orderBy: { createdAt: "desc" },
      select: { action: true, createdAt: true },
    }),
  ]);
  const leftAt = lastChange?.action === "member.leave" ? lastChange.createdAt.getTime() : null;
  return {
    names: members.map((member) => member.user.displayName),
    joinRequest: invite && invite.askedByName !== null ? { id: invite.id, name: invite.askedByName } : null,
    inviteWaiting: invite !== null && invite.usedAt === null,
    partnerLeft: leftAt !== null,
    partnerLeftRecently: leftAt !== null && now - leftAt < LEFT_NOTICE_MS,
  };
}

/** Makes the book, still without people, and the code for its first person. As long as nobody has joined,
 *  calling it again only replaces the code. Null once somebody has: this app is for one couple. */
export async function openBook(db: Db, name: string): Promise<NewInvite | null> {
  return db.$transaction(async (tx) => {
    const existing = await tx.coupleSpace.findFirst({ select: { id: true } });
    if (existing && (await lockBook(tx, existing.id)).length > 0) return null;
    const book = existing
      ? await tx.coupleSpace.update({ where: existing, data: { name } })
      : await tx.coupleSpace.create({ data: { name } });
    return replaceInvite(tx, book.id, "owner");
  });
}

/** Creates the person, if they are new, and puts them into the book. */
async function addMember(tx: Tx, coupleSpaceId: string, role: InviteRole, person: Person): Promise<CurrentUser> {
  const { lineUserId, name: displayName } = person;
  const user = await tx.user.upsert({
    where: { lineUserId },
    update: {},
    create: { lineUserId, displayName },
    select: { id: true, displayName: true },
  });
  await tx.coupleMember.create({ data: { coupleSpaceId, userId: user.id, role } });
  if (role === "owner") await tx.coupleSpace.update({ where: { id: coupleSpaceId }, data: { ownerId: user.id } });
  await recordAudit(tx, { coupleSpaceId, userId: user.id, action: "member.join" });
  return { ...user, coupleSpaceId };
}

/** Uses up a code. The first person of a new book is in at once and comes back; for the second one the
 *  answer is "asked": they wait for a "yes", and nothing but their LINE ID and name is stored, on the
 *  invite. Null: wrong, used or expired code, or no free place. It does not say which, so nobody can find
 *  out what codes exist. */
export async function redeemInvite(db: Db, code: string, person: Person): Promise<CurrentUser | "asked" | null> {
  const codeHash = hashCode(code);
  const found = await db.invite.findUnique({ where: { codeHash }, select: { coupleSpaceId: true } });
  if (!found) return null;
  const { coupleSpaceId } = found;
  const name = displayNameFrom(person.name);

  return db.$transaction(async (tx) => {
    const members = await lockBook(tx, coupleSpaceId);
    const now = new Date();
    const invite = await tx.invite.findFirst({
      where: { codeHash, usedAt: null, expiresAt: { gt: now } }, // only now: things may have changed while we waited
      select: { id: true, role: true },
    });
    if (!invite) return null;

    if (invite.role === "owner") {
      if (members.length > 0) return null;
      await tx.invite.delete({ where: { id: invite.id } });
      return addMember(tx, coupleSpaceId, "owner", { ...person, name });
    }
    if (members.length !== 1) return null;
    await tx.invite.update({
      where: { id: invite.id },
      data: { usedAt: now, askedByLineId: person.lineUserId, askedByName: name, askedAt: now },
    });
    return "asked";
  });
}

/** Has this person entered a code, and is there no answer yet? */
export async function isWaitingForYes(db: Db, lineUserId: string): Promise<boolean> {
  return (await db.invite.count({ where: { askedByLineId: lineUserId, expiresAt: { gt: new Date() } } })) > 0;
}

// The answer to a request. `inviteId` says which person the page had shown: neither a "yes" nor a "no" from
// an old page may count for somebody who has asked later. False if that request does not exist any more.

/** "No." What was stored about the person is deleted. */
export async function declineJoin(db: Db, coupleSpaceId: string, inviteId: string): Promise<boolean> {
  return db.$transaction(async (tx) => {
    await lockBook(tx, coupleSpaceId);
    const { count } = await tx.invite.deleteMany({ where: { id: inviteId, coupleSpaceId } });
    return count > 0;
  });
}

/** "Yes, that is my partner." */
export async function confirmPartner(db: Db, { coupleSpaceId, userId }: Actor, inviteId: string): Promise<boolean> {
  return db.$transaction(async (tx) => {
    if (!isAlone(await lockBook(tx, coupleSpaceId), userId)) return false;
    const invite = await tx.invite.findFirst({
      where: { id: inviteId, coupleSpaceId, expiresAt: { gt: new Date() } },
      select: { askedByLineId: true, askedByName: true },
    });
    if (!invite?.askedByLineId || invite.askedByName === null) return false;
    await tx.invite.delete({ where: { id: inviteId } });
    await addMember(tx, coupleSpaceId, "partner", { lineUserId: invite.askedByLineId, name: invite.askedByName });
    return true;
  });
}
