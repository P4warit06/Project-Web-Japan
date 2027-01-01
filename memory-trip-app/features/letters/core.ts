// Letters for later (see places/core.ts for the design notes).
//
// A letter that waits is a promise: nobody reads it before its day. So the words of a letter are read from the database
// in one place only, and only for somebody who may see them (`readableBy`). For the one it is for, everything else here
// gives a name and a day. And the clock is the one of the server, never what the browser says about "today".
import type { Prisma } from "@/app/generated/prisma/client";
import type { Db } from "@/lib/db-client";
import { holdBook } from "@/lib/db-lock";
import { startOfDay, todayIn } from "@/lib/time-zone";
import type { Actor } from "@/features/audit/core";
import { onlyChanges } from "@/features/common/form-values";
import { PAGE_SIZE, toPage } from "@/features/common/pagination";
import { daysToChoose } from "./days";
import { MAX_WAITING, type LetterBox, type LetterDTO, type LetterHead, type LetterProblem } from "./types";

export type LetterInput = { day: string; content: string };
/** Where somebody is while they write, and when that is. */
type Writing = { timeZone: string; now?: Date };

/** Whoever wrote it can read it, and whoever has opened it. Nobody else. */
export const readableBy = (userId: string) =>
  ({ OR: [{ authorId: userId }, { recipientId: userId, openedAt: { not: null } }] }) satisfies Prisma.LetterWhereInput;

/** Until it is opened, a letter belongs to the one who wrote it. After that, to the one who got it. */
const belongsTo = (userId: string) =>
  ({ OR: [{ authorId: userId, openedAt: null }, { recipientId: userId, openedAt: { not: null } }] }) satisfies Prisma.LetterWhereInput;

const name = { select: { displayName: true } } as const;
const headSelect = { id: true, opensOn: true, opensAt: true, openedAt: true, authorId: true, author: name, recipient: name } as const;
/** Only together with `readableBy`. */
export const letterSelect = { ...headSelect, content: true, writtenOn: true } as const;

type HeadRow = Prisma.LetterGetPayload<{ select: typeof headSelect }>;
type LetterRow = Prisma.LetterGetPayload<{ select: typeof letterSelect }>;

const dayOf = (date: Date) => date.toISOString().slice(0, 10);

function toHead({ id, opensOn, opensAt, openedAt, authorId, author, recipient }: HeadRow, userId: string, now: Date): LetterHead {
  const isMine = authorId === userId;
  const other = isMine ? recipient : author;
  return { id, day: dayOf(opensOn), isReady: opensAt <= now, isOpened: openedAt !== null, isMine, other: other?.displayName ?? null };
}

export const toLetterDTO = (row: LetterRow, userId: string, now = new Date()): LetterDTO => ({
  ...toHead(row, userId, now),
  content: row.content,
  writtenOn: dayOf(row.writtenOn),
});

const soonestFirst = [{ opensAt: "asc" }, { id: "asc" }] satisfies Prisma.LetterOrderByWithRelationInput[];

/** What waits for this person and what they wrote, and the letters that were opened, page by page. The later pages
 *  hold only those. */
export async function listLettersFor(db: Db, { coupleSpaceId, userId }: Actor, cursor?: string, now = new Date()): Promise<LetterBox> {
  const waiting = async (who: Prisma.LetterWhereInput) => {
    if (cursor) return [];
    const where = { ...who, coupleSpaceId, openedAt: null };
    const rows = await db.letter.findMany({ where, select: headSelect, orderBy: soonestFirst, take: MAX_WAITING });
    return rows.map((row) => toHead(row, userId, now));
  };
  const opened = async (): Promise<LetterBox["opened"]> => {
    const where = { coupleSpaceId, openedAt: { not: null }, ...readableBy(userId) };
    if (cursor && !(await db.letter.findFirst({ where: { id: cursor, ...where }, select: { id: true } }))) return { items: [], nextCursor: null };
    const rows = await db.letter.findMany({
      where,
      select: headSelect,
      orderBy: [{ opensOn: "desc" }, { id: "desc" }],
      take: PAGE_SIZE + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    return toPage(rows, (row) => toHead(row, userId, now));
  };
  const [forMe, fromMe, page] = await Promise.all([waiting({ recipientId: userId }), waiting({ authorId: userId }), opened()]);
  return { forMe, fromMe, opened: page };
}

/** For the home page: the letter to this person whose day comes first, of those they have not opened yet. */
export async function nextLetterFor(db: Db, { coupleSpaceId, userId }: Actor, now = new Date()): Promise<LetterHead | null> {
  const where = { coupleSpaceId, recipientId: userId, openedAt: null };
  const row = await db.letter.findFirst({ where, select: headSelect, orderBy: soonestFirst });
  return row && toHead(row, userId, now);
}

/** Null if there is no such letter for this person to read: also while it still waits for them. */
export async function getLetterFor(db: Db, { coupleSpaceId, userId }: Actor, id: string, now = new Date()): Promise<LetterDTO | null> {
  const row = await db.letter.findFirst({ where: { id, coupleSpaceId, ...readableBy(userId) }, select: letterSelect });
  return row && toLetterDTO(row, userId, now);
}

const todayThere = ({ timeZone, now }: Writing) => todayIn(timeZone, now);

/** The day as it is stored: to read, and the moment when it begins where the writer is now. Null if it cannot be chosen. */
function opening(day: string, writing: Writing): { opensOn: Date; opensAt: Date } | null {
  const { first, last } = daysToChoose(todayThere(writing));
  return day >= first && day <= last ? { opensOn: new Date(day), opensAt: startOfDay(day, writing.timeZone) } : null;
}

/** `to`: the person the page named. If they have left meanwhile, and maybe somebody else has joined, nobody gets the
 *  letter. `newId`: see `createPlaceFor`. */
export async function createLetterFor(
  db: Db,
  { coupleSpaceId, userId }: Actor,
  to: string,
  { day, content }: LetterInput,
  writing: Writing,
  newId?: string,
): Promise<{ id: string } | { problem: LetterProblem }> {
  const when = opening(day, writing);
  if (!when) return { problem: "letters.badDay" };
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const isPartner = to !== userId && (await tx.coupleMember.count({ where: { coupleSpaceId, userId: to } })) > 0;
    if (!isPartner) return { problem: "letters.noReader" };
    const waiting = { coupleSpaceId, authorId: userId, openedAt: null, id: { not: newId } };
    if ((await tx.letter.count({ where: waiting })) >= MAX_WAITING) return { problem: "letters.full" };
    return tx.letter.upsert({
      where: { id: newId ?? "", coupleSpaceId, authorId: userId },
      create: { id: newId, coupleSpaceId, authorId: userId, recipientId: to, content, writtenOn: new Date(todayThere(writing)), ...when },
      update: {},
      select: { id: true },
    });
  });
}

/** Returns null when it is saved. A letter keeps its day as long as nobody chooses another one, also when that day has
 *  come and nobody has opened it. `was`: see `updatePlaceFor`. */
export async function updateLetterFor(
  db: Db,
  { coupleSpaceId, userId }: Actor,
  id: string,
  input: LetterInput,
  writing: Writing,
  was?: LetterInput,
): Promise<LetterProblem | null> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const letter = await tx.letter.findFirst({
      where: { id, coupleSpaceId, authorId: userId },
      select: { opensOn: true, openedAt: true, recipientId: true },
    });
    if (!letter) return "letters.gone";
    if (letter.openedAt) return "letters.wasOpened";
    if (!letter.recipientId) return "letters.noReader";
    const { day, content } = onlyChanges(input, was);
    const isNewDay = day !== undefined && day !== dayOf(letter.opensOn);
    const when = isNewDay ? opening(day, writing) : {};
    if (!when) return "letters.badDay";
    await tx.letter.update({ where: { id }, data: { content, ...when }, select: { id: true } });
    return null;
  });
}

/** Opens a letter for the one it is for, once its day has begun. Returns null when it is open. From now on it is theirs. */
export async function openLetterFor(db: Db, { coupleSpaceId, userId }: Actor, id: string, now = new Date()): Promise<LetterProblem | null> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const letter = await tx.letter.findFirst({
      where: { id, coupleSpaceId, recipientId: userId },
      select: { opensAt: true, openedAt: true },
    });
    if (!letter) return "letters.gone";
    if (letter.openedAt) return null; // a second tap
    if (letter.opensAt > now) return "letters.notYet";
    await tx.letter.update({ where: { id }, data: { openedAt: now }, select: { id: true } });
    return null;
  });
}

/** Takes back a letter that nobody has opened, or deletes one that this person has opened. Returns false if they can
 *  still read it: they wrote it, and it was opened at the last moment. */
export async function deleteLetterFor(db: Db, { coupleSpaceId, userId }: Actor, id: string): Promise<boolean> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    await tx.letter.deleteMany({ where: { id, coupleSpaceId, ...belongsTo(userId) } });
    return (await tx.letter.count({ where: { id, coupleSpaceId, ...readableBy(userId) } })) === 0;
  });
}

/** For leaving the book. What this person wrote and nobody has opened never arrives, and what they have opened goes
 *  with them. The partner keeps the rest: what they opened, and what they wrote. From both, the database then takes the
 *  name of the one who has left. So a letter to them is a letter to nobody, and nobody can ever open it. */
export async function deleteLettersOf(tx: Prisma.TransactionClient, { coupleSpaceId, userId }: Actor): Promise<void> {
  await tx.letter.deleteMany({ where: { coupleSpaceId, ...belongsTo(userId) } });
}
