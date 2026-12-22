// Chat data logic (see places/core.ts for the design notes). One difference from the other
// features: a chat is private to ONE person, so every query is limited to the user as well as
// the couple. The partner gets nothing back, exactly like a stranger.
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

/** The last `limit` messages, oldest first: what the bot gets to see. */
export async function recentTurnsFor(db: Db, owner: ChatOwner, limit: number): Promise<ChatTurn[]> {
  const rows = await db.chatMessage.findMany({
    where: ownedBy(owner),
    select: { role: true, content: true },
    orderBy: { seq: "desc" },
    take: limit,
  });
  return rows.reverse().map((m) => ({ role: toRole(m.role), content: m.content }));
}

/** Saves a message and its answer together: both or neither. Starts the chat if there is none.
 *  `lineMessageId` is set for messages from LINE and marks both rows (see schema.prisma). */
export async function saveExchangeFor(
  db: Db,
  owner: ChatOwner,
  content: string,
  reply: ChatTurn,
  lineMessageId?: string,
): Promise<[ChatMessageDTO, ChatMessageDTO]> {
  const { coupleSpaceId, userId } = owner;
  return db.$transaction(async (tx) => {
    const { id: sessionId } = await tx.chatSession.upsert({
      where: { coupleSpaceId_userId: { coupleSpaceId, userId } },
      create: { coupleSpaceId, userId },
      update: {},
      select: { id: true },
    });
    const save = async (turn: ChatTurn) =>
      toMessageDTO(await tx.chatMessage.create({ data: { sessionId, lineMessageId, ...turn }, select: messageSelect }));
    return [await save({ role: "user", content }), await save(reply)];
  });
}

/** Deletes the messages for good (no "deleted" flag, no copy). Returns how many. */
export async function clearHistoryFor(db: Db, owner: ChatOwner): Promise<number> {
  const { count } = await db.chatMessage.deleteMany({ where: ownedBy(owner) });
  return count;
}
