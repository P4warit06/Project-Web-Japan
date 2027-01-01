// Memory data logic (see places/core.ts for the design notes).
import type { Prisma } from "@/app/generated/prisma/client";
import type { Db } from "@/lib/db-client";
import { cleanText } from "@/lib/clean-text";
import { holdBook } from "@/lib/db-lock";
import { recordAudit, type Actor } from "@/features/audit/core";
import { PAGE_SIZE, toPage } from "@/features/common/pagination";
import { onlyChanges } from "@/features/common/form-values";
import type { Page } from "@/features/common/types";
import { mediaSelect, oldestPhotoFirst, toMediaDTO } from "@/features/media/mapper";
import { MOODS, type MemoryDTO, type MemorySide, type Mood } from "./types";

export type MemoryInput = {
  title: string;
  content: string;
  happenedAt: Date;
  mood: Mood | null;
  tags: string[]; // already normalized (see normalizeTags)
};

export const MAX_TAGS = 10;
export const MAX_TAG_LENGTH = 30;

/** Splits "Kyoto, #food ,kyoto" into ["kyoto","food"]. Returns null if too many / too long. */
export function normalizeTags(raw: string): string[] | null {
  const seen = new Set<string>();
  for (const part of cleanText(raw).split(",")) {
    const name = part.replace(/^[\s#]+/, "").trim().replace(/\s+/g, " ").toLowerCase();
    if (!name) continue;
    if (name.length > MAX_TAG_LENGTH) return null;
    seen.add(name);
  }
  return seen.size > MAX_TAGS ? null : [...seen];
}

/** Who wrote a memory, and what the other one adds to it. */
export const voicesSelect = {
  author: { select: { id: true, displayName: true } },
  sides: { select: { heart: true, content: true, user: { select: { id: true, displayName: true } } }, orderBy: { userId: "asc" } },
} as const;

type VoicesRow = {
  author: { id: string; displayName: string } | null;
  sides: { heart: boolean; content: string | null; user: { id: string; displayName: string } }[];
};

export const toVoices = ({ author, sides }: VoicesRow): Pick<MemoryDTO, "author" | "sides"> => ({
  author: author && { id: author.id, name: author.displayName },
  sides: sides.map(({ heart, content, user }): MemorySide => ({ userId: user.id, name: user.displayName, heart, content })),
});

export const memorySelect = {
  id: true,
  tripId: true,
  title: true,
  content: true,
  happenedAt: true,
  mood: true,
  trip: { select: { title: true } },
  tags: { select: { name: true }, orderBy: { name: "asc" } },
  ...voicesSelect,
  media: { select: mediaSelect, orderBy: oldestPhotoFirst },
} as const;

type MemoryRow = VoicesRow & {
  id: string;
  tripId: string;
  title: string;
  content: string;
  happenedAt: Date;
  mood: string | null;
  trip: { title: string };
  tags: { name: string }[];
  media: Parameters<typeof toMediaDTO>[0][];
};

export function toMemoryDTO(m: MemoryRow): MemoryDTO {
  return {
    id: m.id,
    tripId: m.tripId,
    tripTitle: m.trip.title,
    title: m.title,
    content: m.content,
    happenedAt: m.happenedAt.toISOString(),
    mood: (MOODS as readonly string[]).includes(m.mood ?? "") ? (m.mood as Mood) : null,
    tags: m.tags.map((t) => t.name),
    ...toVoices(m),
    media: m.media.map(toMediaDTO),
  };
}

export async function listMemoriesFor(
  db: Db,
  coupleSpaceId: string,
  opts: { tripId?: string; cursor?: string } = {},
): Promise<Page<MemoryDTO>> {
  const where = {
    trip: { coupleSpaceId },
    ...(opts.tripId ? { tripId: opts.tripId } : {}),
  };
  if (opts.cursor && !(await db.memoryEntry.findFirst({ where: { id: opts.cursor, ...where }, select: { id: true } }))) {
    return { items: [], nextCursor: null };
  }
  const rows = await db.memoryEntry.findMany({
    where,
    select: memorySelect,
    orderBy: [{ happenedAt: "desc" }, { id: "desc" }],
    take: PAGE_SIZE + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });
  return toPage(rows, toMemoryDTO);
}

export async function getMemoryFor(
  db: Db,
  coupleSpaceId: string,
  id: string,
): Promise<MemoryDTO | null> {
  const row = await db.memoryEntry.findFirst({
    where: { id, trip: { coupleSpaceId } },
    select: memorySelect,
  });
  return row ? toMemoryDTO(row) : null;
}

const tagLinks = (coupleSpaceId: string, names: string[]) =>
  names.map((name) => ({
    where: { coupleSpaceId_name: { coupleSpaceId, name } },
    create: { coupleSpaceId, name },
  }));

/** Tags no memory uses any more are removed so the table does not grow forever. */
export async function pruneUnusedTags(db: Pick<Db, "tag">, coupleSpaceId: string) {
  await db.tag.deleteMany({ where: { coupleSpaceId, memories: { none: {} } } });
}

/** Returns the new id, or null if the trip is not in this couple space. `newId`: see `createPlaceFor`. */
export async function createMemoryFor(
  db: Db,
  actor: Actor,
  tripId: string,
  input: MemoryInput,
  newId?: string,
): Promise<string | null> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, actor.coupleSpaceId);
    return addMemory(tx, actor, tripId, input, newId);
  });
}

/** `createMemoryFor` as a part of something larger, in a transaction that holds the book already. */
export async function addMemory(
  tx: Prisma.TransactionClient,
  { coupleSpaceId, userId: authorId }: Actor,
  tripId: string,
  input: MemoryInput,
  newId?: string,
): Promise<string | null> {
  if (!(await tx.trip.findFirst({ where: { id: tripId, coupleSpaceId }, select: { id: true } }))) return null;
  const { tags, ...data } = input;
  const memory = await tx.memoryEntry.upsert({
    where: { id: newId ?? "", tripId },
    create: { ...data, id: newId, tripId, authorId, tags: { connectOrCreate: tagLinks(coupleSpaceId, tags) } },
    update: {},
    select: { id: true },
  });
  return memory.id;
}

/** Returns the trip id (for redirects), or null if not found in this couple space. `was`: see `updatePlaceFor`. */
export async function updateMemoryFor(
  db: Db,
  coupleSpaceId: string,
  id: string,
  input: MemoryInput,
  was?: MemoryInput,
): Promise<string | null> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const existing = await tx.memoryEntry.findFirst({ where: { id, trip: { coupleSpaceId } }, select: { tripId: true } });
    if (!existing) return null;
    const { tags, ...changes } = onlyChanges(input, was);
    await tx.memoryEntry.update({ where: { id }, data: { ...changes, tags: tags && { set: [] } } });
    if (tags) {
      await tx.memoryEntry.update({ where: { id }, data: { tags: { connectOrCreate: tagLinks(coupleSpaceId, tags) } } });
      await pruneUnusedTags(tx, coupleSpaceId);
    }
    return existing.tripId;
  });
}

/** Changes one's own side of a memory: nobody can write in the name of somebody else. The one who wrote the memory has
 *  no second side; if nobody knows who that was, both can add one. False if there is nothing to add a side to. */
export async function changeSideFor(
  db: Db,
  { coupleSpaceId, userId }: Actor,
  memoryEntryId: string,
  change: { heart: boolean } | { content: string | null },
): Promise<boolean> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const memory = await tx.memoryEntry.findFirst({ where: { id: memoryEntryId, trip: { coupleSpaceId } }, select: { authorId: true } });
    if (!memory || memory.authorId === userId) return false;
    const mine = { memoryEntryId, userId };
    const side = await tx.memorySide.upsert({ where: { memoryEntryId_userId: mine }, create: { ...mine, ...change }, update: change });
    if (!side.heart && side.content === null) await tx.memorySide.delete({ where: { memoryEntryId_userId: mine } });
    return true;
  });
}

/** Deletes the memory; its photos stay on the trip. Returns the trip id (for redirects), or null if
 *  not found in this couple space. */
export async function deleteMemoryFor(db: Db, actor: Actor, id: string): Promise<string | null> {
  const { coupleSpaceId } = actor;
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const memory = await tx.memoryEntry.findFirst({ where: { id, trip: { coupleSpaceId } }, select: { tripId: true } });
    if (!memory) return null;
    await tx.memoryEntry.delete({ where: { id } });
    await pruneUnusedTags(tx, coupleSpaceId);
    await recordAudit(tx, { ...actor, action: "memory.delete", resource: { type: "memory", id } });
    return memory.tripId;
  });
}
