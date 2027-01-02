// Many photos of one trip at once (M17). Photos of another trip or another book are not found here: nothing happens to
// them. Pure of Next.js, like core.ts.
import { recordAudit, type Actor } from "@/features/audit/core";
import { putPhotosIntoBin } from "@/features/bin/pack";
import { addMemory, type MemoryInput } from "@/features/memories/core";
import type { Prisma } from "@/app/generated/prisma/client";
import type { Db } from "@/lib/db-client";
import { holdBook } from "@/lib/db-lock";
import { listMediaFor } from "./core";
import { startOfDay } from "./taken-at";
import { TIDY_PAGE_SIZE, type StillToTidy, type TidyDTO } from "./types";

/** What somebody has ticked. */
export type Ticked = {
  tripId: string;
  ids: string[];
  /** For those that were in a memory when the person looked at them: in which one. */
  was?: Record<string, string>;
};

/** "moved": the other one has just put some of them into a memory the person does not know of. Then nothing changes,
 *  and the person looks again: otherwise one of the two would undo the work of the other without knowing it. */
export type TidyProblem = "notFound" | "moved";

export async function getTidyFor(
  db: Db,
  actor: Actor,
  tripId: string,
  opts: { only?: StillToTidy; cursor?: string } = {},
): Promise<TidyDTO> {
  const { coupleSpaceId, userId } = actor;
  const [page, known, memories] = await Promise.all([
    listMediaFor(db, actor, { ...opts, tripId, size: TIDY_PAGE_SIZE }),
    // Counts the rows, and for these two columns the ones that are not null.
    db.mediaAsset.count({ where: { tripId, coupleSpaceId }, select: { _all: true, memoryEntryId: true, takenAt: true } }),
    db.memoryEntry.findMany({
      where: { tripId, trip: { coupleSpaceId } },
      select: { id: true, title: true, happenedAt: true },
      orderBy: [{ happenedAt: "desc" }, { id: "desc" }],
    }),
  ]);
  return {
    photos: page.items.map(({ id, memoryId, takenAt, thumbUrl, hearts }) => ({
      id, memoryId, takenAt, thumbUrl, loved: hearts.some((person) => person.id === userId),
    })),
    nextCursor: page.nextCursor,
    counts: { all: known._all, loose: known._all - known.memoryEntryId, undated: known._all - known.takenAt },
    memories: memories.map((memory) => ({ ...memory, happenedAt: memory.happenedAt.toISOString() })),
  };
}

/** The ids of those that are there, or why they have to stay as they are. `target`: the memory they are going to. */
async function findTicked(
  tx: Prisma.TransactionClient,
  coupleSpaceId: string,
  { tripId, ids, was }: Ticked,
  target?: string | null,
): Promise<string[] | TidyProblem> {
  const photos = await tx.mediaAsset.findMany({
    where: { id: { in: ids }, tripId, coupleSpaceId },
    select: { id: true, memoryEntryId: true },
  });
  if (photos.length === 0) return "notFound";
  const isNews = ({ id, memoryEntryId: now }: (typeof photos)[number]) => now !== null && now !== target && now !== was?.[id];
  return photos.some(isNews) ? "moved" : photos.map((photo) => photo.id);
}

async function link(tx: Prisma.TransactionClient, ids: string[], memory: { id: string; happenedAt: Date } | null): Promise<void> {
  const where = { id: { in: ids } };
  await tx.mediaAsset.updateMany({ where, data: { memoryEntryId: memory?.id ?? null } });
  if (!memory) return;
  await tx.mediaAsset.updateMany({ where: { ...where, takenAt: null }, data: { takenAt: startOfDay(memory.happenedAt) } });
}

/** Puts them into a memory of their trip, or (null) takes them out of theirs. Null: done. */
export async function putIntoMemoryFor(
  db: Db,
  coupleSpaceId: string,
  photos: Ticked,
  memoryId: string | null,
): Promise<TidyProblem | null> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const memory = memoryId
      ? await tx.memoryEntry.findFirst({
          where: { id: memoryId, tripId: photos.tripId, trip: { coupleSpaceId } },
          select: { id: true, happenedAt: true },
        })
      : null;
    if (memoryId && !memory) return "notFound";
    const found = await findTicked(tx, coupleSpaceId, photos, memoryId);
    if (!Array.isArray(found)) return found;
    await link(tx, found, memory);
    return null;
  });
}

/** Writes a memory and puts them into it: both or nothing. `newId`: see `createPlaceFor`. */
export async function writeMemoryWithFor(
  db: Db,
  actor: Actor,
  photos: Ticked,
  input: MemoryInput,
  newId?: string,
): Promise<{ memoryId: string } | TidyProblem> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, actor.coupleSpaceId);
    const found = await findTicked(tx, actor.coupleSpaceId, photos, newId);
    if (!Array.isArray(found)) return found;
    const memoryId = await addMemory(tx, actor, photos.tripId, input, newId);
    if (!memoryId) return "notFound";
    await link(tx, found, { id: memoryId, happenedAt: input.happenedAt });
    return { memoryId };
  });
}

/** Puts them into the bin, as one thing that comes back as a whole. Returns the id of its entry there. */
export async function deletePhotosFor(db: Db, actor: Actor, photos: Ticked): Promise<{ entryId: string } | TidyProblem> {
  const { coupleSpaceId } = actor;
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const found = await findTicked(tx, coupleSpaceId, photos);
    if (!Array.isArray(found)) return found;
    const entryId = await putPhotosIntoBin(tx, coupleSpaceId, photos.tripId, found);
    await recordAudit(tx, { ...actor, action: "photo.delete", resource: found.map((id) => ({ type: "photo" as const, id })) });
    return { entryId };
  });
}
