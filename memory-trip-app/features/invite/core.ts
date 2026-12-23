// Invite codes: the only way into a book. One code lets one person in, once. (No "server-only" here:
// scripts/book/create.ts uses this file too.)
import { createHash, randomInt } from "node:crypto";
import { recordAudit } from "@/features/audit/core";
import type { CurrentUser } from "@/features/auth/members";
import { Prisma } from "@/app/generated/prisma/client";
import type { Db } from "@/lib/db-client";

/** The place a code gives: "owner" for the first person of a new book, "partner" for the second. */
type InviteRole = "owner" | "partner";
/** The code exists in readable form only here, on its way to the person who asked for it. */
export type NewInvite = { code: string; expiresAt: Date };

// No 0/O and no 1/I/L: people read a code aloud and type it on a phone.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const DAY_MS = 24 * 60 * 60 * 1000;
const LIFETIME_MS: Record<InviteRole, number> = { owner: DAY_MS, partner: 7 * DAY_MS };
const MAX_NAME_LENGTH = 40;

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

/** Makes a code for one place in the book. Codes made before stop working. */
async function replaceInvite(tx: Prisma.TransactionClient, coupleSpaceId: string, role: InviteRole): Promise<NewInvite> {
  const code = newCode();
  const expiresAt = new Date(Date.now() + LIFETIME_MS[role]);
  await tx.invite.deleteMany({ where: { coupleSpaceId } });
  await tx.invite.create({ data: { coupleSpaceId, role, codeHash: hashCode(code), expiresAt } });
  return { code, expiresAt };
}

/** A code for the second person, or null when the book is full. */
export async function invitePartner(db: Db, inviter: CurrentUser): Promise<NewInvite | null> {
  const { id: userId, coupleSpaceId } = inviter;
  return db.$transaction(async (tx) => {
    if ((await tx.coupleMember.count({ where: { coupleSpaceId } })) > 1) return null;
    await recordAudit(tx, { coupleSpaceId, userId, action: "invite.create" });
    return replaceInvite(tx, coupleSpaceId, "partner");
  });
}

export async function cancelInviteFor(db: Db, coupleSpaceId: string): Promise<void> {
  await db.invite.deleteMany({ where: { coupleSpaceId } });
}

/** Who is in the book, the owner first, and whether a code is waiting to be used. */
export async function bookPeopleFor(db: Db, coupleSpaceId: string): Promise<{ names: string[]; inviteWaiting: boolean }> {
  const [members, waiting] = await Promise.all([
    db.coupleMember.findMany({
      where: { coupleSpaceId },
      orderBy: { role: "asc" },
      select: { user: { select: { displayName: true } } },
    }),
    db.invite.count({ where: { coupleSpaceId, usedAt: null, expiresAt: { gt: new Date() } } }),
  ]);
  return { names: members.map((m) => m.user.displayName), inviteWaiting: waiting > 0 };
}

/** Makes the book, still without people, and the code for its first person. As long as nobody has joined,
 *  calling it again only replaces the code. Null once somebody has: this app is for one couple. */
export async function openBook(db: Db, name: string): Promise<NewInvite | null> {
  return db.$transaction(async (tx) => {
    if ((await tx.coupleMember.count()) > 0) return null;
    const empty = await tx.coupleSpace.findFirst({ select: { id: true } });
    const book = empty
      ? await tx.coupleSpace.update({ where: empty, data: { name } })
      : await tx.coupleSpace.create({ data: { name } });
    return replaceInvite(tx, book.id, "owner");
  });
}

const placeTaken = (err: unknown) => err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

/** Lets a person into the book, or gives null: wrong, used or expired code, or no free place. The answer
 *  does not say which, so nobody can find out what codes exist. `person` must come from a checked token. */
export async function redeemInvite(
  db: Db,
  code: string,
  person: { lineUserId: string; name: string },
): Promise<CurrentUser | null> {
  const { lineUserId, name } = person;
  const displayName = Array.from(name.trim()).slice(0, MAX_NAME_LENGTH).join(""); // whole characters: an emoji is two units
  const now = new Date();
  try {
    return await db.$transaction(async (tx) => {
      // Finding and using up the code is one statement: two people at once cannot both get it.
      const [invite] = await tx.invite.updateManyAndReturn({
        where: { codeHash: hashCode(code), usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
        select: { coupleSpaceId: true, role: true },
      });
      if (!invite) return null;

      const { coupleSpaceId, role } = invite;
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
    });
  } catch (err) {
    if (placeTaken(err)) return null; // the database refused a third person, and undid everything above
    throw err;
  }
}
