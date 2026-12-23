// What the chatbot may know. A row in AiMemory means "this person lets the bot use this memory"; no
// row means no. Like the chat it belongs to ONE person: every query is limited to that person, and to
// their own book. Changes are not in the audit log, on purpose (features/audit/core.ts).
import type { ChatOwner } from "@/features/chat/core";
import type { MemoryNote } from "@/lib/ai/provider";
import type { Db } from "@/lib/db-client";
import type { ChatbotMemories, MemoryPermission } from "./types";

/** Everything allowed goes along with every message, so the number and the length are limited. */
export const MAX_ALLOWED = 20;
const MAX_NOTE_LENGTH = 300;

const allowedBy = ({ coupleSpaceId, userId }: ChatOwner) => ({ userId, memory: { trip: { coupleSpaceId } } });
const oldestFirst = [{ memory: { happenedAt: "asc" } }, { id: "asc" }] as const;

/** Counts whole characters, so that no emoji is cut in half. */
function shorten(text: string): string {
  const chars = [...text];
  return chars.length <= MAX_NOTE_LENGTH ? text : `${chars.slice(0, MAX_NOTE_LENGTH - 1).join("")}…`;
}

/** What goes to the AI with each message: the allowed memories as they are now, shortened. Nothing
 *  while the person's main switch is off. */
export async function memoryNotesFor(db: Db, owner: ChatOwner): Promise<MemoryNote[]> {
  const switchedOff = { coupleSpaceId: owner.coupleSpaceId, memoryEnabled: false };
  const rows = await db.aiMemory.findMany({
    where: { ...allowedBy(owner), user: { chats: { none: switchedOff } } },
    select: { memory: { select: { title: true, content: true, happenedAt: true, trip: { select: { title: true } } } } },
    orderBy: [...oldestFirst],
  });
  return rows.map(({ memory }) => ({
    title: memory.title,
    date: memory.happenedAt.toISOString().slice(0, 10),
    trip: memory.trip.title,
    text: shorten(memory.content),
  }));
}

/** The main switch. Someone without a chat has never touched it: it starts as on, with nothing allowed. */
async function isMemoryUseOnFor(db: Db, { coupleSpaceId, userId }: ChatOwner): Promise<boolean> {
  const session = await db.chatSession.findUnique({
    where: { coupleSpaceId_userId: { coupleSpaceId, userId } },
    select: { memoryEnabled: true },
  });
  return session?.memoryEnabled ?? true;
}

export async function setMemoryUseFor(db: Db, { coupleSpaceId, userId }: ChatOwner, on: boolean): Promise<void> {
  // Two steps, not an upsert: two of those at the same moment collide when there is no chat yet.
  await db.chatSession.createMany({ data: { coupleSpaceId, userId }, skipDuplicates: true });
  await db.chatSession.updateMany({ where: { coupleSpaceId, userId }, data: { memoryEnabled: on } });
}

/** For the Settings page. */
export async function chatbotMemoriesFor(db: Db, owner: ChatOwner): Promise<ChatbotMemories> {
  const [on, rows] = await Promise.all([
    isMemoryUseOnFor(db, owner),
    db.aiMemory.findMany({
      where: allowedBy(owner),
      select: { memory: { select: { id: true, title: true, happenedAt: true, trip: { select: { title: true } } } } },
      orderBy: [...oldestFirst],
    }),
  ]);
  const allowed = rows.map(({ memory: { id, title, happenedAt, trip } }) => ({
    id,
    title,
    tripTitle: trip.title,
    happenedAt: happenedAt.toISOString(),
  }));
  return { on, allowed };
}

/** For the page of one memory. */
export async function memoryPermissionFor(db: Db, owner: ChatOwner, memoryId: string): Promise<MemoryPermission> {
  const [on, rows] = await Promise.all([
    isMemoryUseOnFor(db, owner),
    db.aiMemory.count({ where: { memoryEntryId: memoryId, ...allowedBy(owner) } }),
  ]);
  return { on, allowed: rows > 0 };
}

export async function allowMemoryFor(
  db: Db,
  owner: ChatOwner,
  memoryId: string,
): Promise<"allowed" | "notFound" | "full"> {
  const { coupleSpaceId, userId } = owner;
  return db.$transaction(async (tx) => {
    // One change at a time per person: two taps at once cannot both take the last place.
    await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
    const memory = await tx.memoryEntry.findFirst({
      where: { id: memoryId, trip: { coupleSpaceId } },
      select: { aiMemories: { where: { userId }, select: { id: true } } },
    });
    if (!memory) return "notFound";
    if (memory.aiMemories.length > 0) return "allowed";
    if ((await tx.aiMemory.count({ where: allowedBy(owner) })) >= MAX_ALLOWED) return "full";
    await tx.aiMemory.create({ data: { userId, memoryEntryId: memoryId } });
    return "allowed";
  });
}

export async function forbidMemoryFor(db: Db, { userId }: ChatOwner, memoryId: string): Promise<void> {
  await db.aiMemory.deleteMany({ where: { userId, memoryEntryId: memoryId } });
}
