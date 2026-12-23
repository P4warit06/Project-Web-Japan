// Chat data logic (see places/core.ts for the design notes). One difference from the other
// features: a chat is private to ONE person, so every query is limited to the user as well as
// the couple. The partner gets nothing back, exactly like a stranger.
import type { Prisma } from "@/app/generated/prisma/client";
import type { Db } from "@/lib/db-client";
import { CHAT_ROLES, type ChatRole, type ChatTurn } from "@/lib/ai/provider";
import { PAGE_SIZE, toPage } from "@/features/common/pagination";
import type { Page } from "@/features/common/types";
import type { ChatMessageDTO } from "./types";

export type ChatOwner = { coupleSpaceId: string; userId: string };

const ownedBy = ({ coupleSpaceId, userId }: ChatOwner) => ({ session: { coupleSpaceId, userId } });
const messageSelect = { id: true, role: true, content: true, createdAt: true } as const;
type MessageRow = { id: string; role: string; content: string; createdAt: Date };

const toRole = (role: string): ChatRole =>
  (CHAT_ROLES as readonly string[]).includes(role) ? (role as ChatRole) : "assistant";

const toMessageDTO = (m: MessageRow): ChatMessageDTO => ({
  id: m.id,
  role: toRole(m.role),
  content: m.content,
  createdAt: m.createdAt.toISOString(),
});

/** One page, oldest message first, starting from the newest. `nextCursor` leads to OLDER messages. */
export async function listMessagesFor(
  db: Db,
  owner: ChatOwner,
  cursor?: string,
): Promise<Page<ChatMessageDTO>> {
  const where = ownedBy(owner);
  if (cursor && !(await db.chatMessage.findFirst({ where: { id: cursor, ...where }, select: { id: true } }))) {
    return { items: [], nextCursor: null };
  }
  const rows = await db.chatMessage.findMany({
    where,
    select: messageSelect,
    orderBy: { seq: "desc" },
    take: PAGE_SIZE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  const page = toPage(rows, toMessageDTO);
  return { ...page, items: page.items.reverse() };
}

/** The last `limit` messages, oldest first: what the bot gets to see. A real AI (`forAi`) sees only what
 *  was written by somebody who knew about the AI company. */
export async function recentTurnsFor(db: Db, owner: ChatOwner, limit: number, forAi: boolean): Promise<ChatTurn[]> {
  const rows = await db.chatMessage.findMany({
    where: { ...ownedBy(owner), ...(forAi && { forAi }) },
    select: { role: true, content: true },
    orderBy: { seq: "desc" },
    take: limit,
  });
  return rows.reverse().map((m) => ({ role: toRole(m.role), content: m.content }));
}

/** The person's chat, for one change at a time: exchanges that arrive together do not get mixed, and
 *  clearing and saving take turns. Starts the chat if there is none (not with an upsert: two of those
 *  at the same moment collide). */
async function lockChat(tx: Prisma.TransactionClient, { coupleSpaceId, userId }: ChatOwner) {
  await tx.chatSession.createMany({ data: { coupleSpaceId, userId }, skipDuplicates: true });
  const [chat] = await tx.$queryRaw<{ id: string; clears: number }[]>`
    SELECT "id", "clears" FROM "ChatSession"
    WHERE "coupleSpaceId" = ${coupleSpaceId} AND "userId" = ${userId} FOR NO KEY UPDATE`;
  return chat;
}

/** How often this chat was cleared. Look as soon as a message arrives, and hand it to saveExchangeFor. */
export async function clearsFor(db: Db, { coupleSpaceId, userId }: ChatOwner): Promise<number> {
  const chat = await db.chatSession.findUnique({
    where: { coupleSpaceId_userId: { coupleSpaceId, userId } },
    select: { clears: true },
  });
  return chat?.clears ?? 0;
}

type SaveOptions = {
  /** Set for messages from LINE; marks both rows (see schema.prisma). */
  lineMessageId?: string;
  /** What clearsFor() said when the message arrived. */
  clears: number;
  /** May a real AI see this later? Only if the person knew about the AI company when they wrote it. */
  forAi: boolean;
};

/** Saves a message and its answer together: both or neither. Null when the chat was cleared while the
 *  answer was being written: whoever clears it wants this message gone too. */
export async function saveExchangeFor(
  db: Db,
  owner: ChatOwner,
  content: string,
  reply: ChatTurn,
  { lineMessageId, clears, forAi }: SaveOptions,
): Promise<[ChatMessageDTO, ChatMessageDTO] | null> {
  return db.$transaction(async (tx) => {
    const chat = await lockChat(tx, owner);
    if (clears !== chat.clears) return null;
    const sessionId = chat.id;
    const save = async (turn: ChatTurn) =>
      toMessageDTO(await tx.chatMessage.create({ data: { sessionId, lineMessageId, forAi, ...turn }, select: messageSelect }));
    return [await save({ role: "user", content }), await save(reply)];
  });
}

/** Deletes the messages for good (no "deleted" flag, no copy), and the one that is being answered right
 *  now is not saved any more. Returns how many were deleted. */
export async function clearHistoryFor(db: Db, owner: ChatOwner): Promise<number> {
  return db.$transaction(async (tx) => {
    const { id: sessionId } = await lockChat(tx, owner);
    await tx.chatSession.update({ where: { id: sessionId }, data: { clears: { increment: 1 } } });
    const { count } = await tx.chatMessage.deleteMany({ where: { sessionId } });
    return count;
  });
}

/** Since when this person has known that messages go to an AI company. Null: nobody has told them. */
export async function aiNoticeFor(db: Db, userId: string): Promise<Date | null> {
  return (await db.user.findUniqueOrThrow({ where: { id: userId }, select: { aiNoticeAt: true } })).aiNoticeAt;
}

/** Call this once the person has really been told, not before. Keeps an earlier moment. */
export async function noteAiFor(db: Db, userId: string): Promise<void> {
  await db.user.updateMany({ where: { id: userId, aiNoticeAt: null }, data: { aiNoticeAt: new Date() } });
}

/** The simple program has answered, and it sends nothing anywhere. So this person has to be told once more
 *  when the real AI is switched on (again). */
export async function forgetAiNoticeFor(db: Db, userId: string): Promise<void> {
  await db.user.updateMany({ where: { id: userId, aiNoticeAt: { not: null } }, data: { aiNoticeAt: null } });
}
