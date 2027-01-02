// The files of pictures: how they get into the storage, and how they go for good. The database and the storage cannot be
// changed in one step, so a file is first marked for deletion (table FileDeletion), in the same transaction that deletes
// its row. After that the file is deleted, and then its mark. A crash or a storage that is down can delay a deletion,
// but never forget it.
import { randomUUID } from "node:crypto";
import { Prisma } from "@/app/generated/prisma/client";
import type { Actor } from "@/features/audit/core";
import type { Db } from "@/lib/db-client";
import { holdBook } from "@/lib/db-lock";
import type { StorageProvider } from "@/lib/storage/types";
import type { ProcessedImage } from "./image";
import { TABLES_WITH_FILES, type TableWithFiles } from "./tables";

const AT_ONCE = 20;
const UPLOAD_LIMIT_MS = 60 * 60_000; // far longer than an upload can take

/** What a photo and the picture of a ticket both say about their files. */
type FileColumns = Omit<Prisma.TicketUncheckedCreateInput, "id" | "bookingId" | "createdAt">;

type Tx = Pick<Db, "$executeRaw">;

/** Deletes every picture of a book for good, wherever it is, or every one that this person has added. */
export async function deleteAllWithFiles(tx: Tx, whose: { coupleSpaceId: string; uploadedById?: string }): Promise<void> {
  for (const table of TABLES_WITH_FILES) await deleteRowsWithFiles(tx, table, whose);
}

/** Deletes rows for good and marks their files, in one statement: no row can go without its files. Call it in the
 *  transaction of the whole deletion. */
export async function deleteRowsWithFiles(
  tx: Tx,
  from: TableWithFiles,
  filter: { coupleSpaceId: string; uploadedById?: string } | { coupleSpaceId: string; id: string } | { entryId: string[] },
): Promise<void> {
  // The names of the table and the columns are the ones in the types above, never something from a request.
  const name = (known: string) => Prisma.raw(`"${known}"`);
  const conditions = Object.entries(filter).map(([column, value]) =>
    Array.isArray(value) ? Prisma.sql`${name(column)} = ANY(${value})` : Prisma.sql`${name(column)} = ${value}`,
  );
  await tx.$executeRaw`
    WITH gone AS (
      DELETE FROM ${name(from)} WHERE ${Prisma.join(conditions, " AND ")} RETURNING "storageKey", "thumbnailKey"
    )
    INSERT INTO "FileDeletion" ("key", "createdAt")
    SELECT unnest(ARRAY["storageKey", "thumbnailKey"]), ${new Date()} FROM gone
    ON CONFLICT ("key") DO NOTHING`;
}

/** Stores the two files of a picture, and then `save` writes its row: in a transaction that holds the book, so what it
 *  looks up there stays true. If anything fails, the files go again. */
export async function storePicture<T>(
  db: Db,
  storage: StorageProvider,
  { coupleSpaceId, userId }: Actor,
  { full, thumb, width, height, mimeType }: ProcessedImage,
  save: (tx: Prisma.TransactionClient, columns: FileColumns) => Promise<T>,
): Promise<T> {
  // Random keys: the original file name is never used for storage (no path tricks, no leaks).
  const base = `${coupleSpaceId}/${randomUUID()}`;
  const [storageKey, thumbnailKey] = [`${base}.webp`, `${base}-thumb.webp`];
  const keys = [storageKey, thumbnailKey];

  await expectUpload(db, keys);
  try {
    await storage.put(storageKey, full, mimeType);
    await storage.put(thumbnailKey, thumb, mimeType);
    return await db.$transaction(async (tx) => {
      await holdBook(tx, coupleSpaceId);
      const saved = await save(tx, { coupleSpaceId, uploadedById: userId, storageKey, thumbnailKey, mimeType, sizeBytes: full.length, width, height });
      await finishUpload(tx, keys);
      return saved;
    });
  } catch (err) {
    // If even this fails, the files are still marked and a later run deletes them.
    await undoUpload(db, storage, keys).catch(() => {});
    throw err;
  }
}

/** Before the files of an upload are stored: marks them, in case the upload breaks off. The date in
 *  the future keeps everybody else away from them while it is running. */
export async function expectUpload(db: Pick<Db, "fileDeletion">, keys: string[]): Promise<void> {
  const createdAt = new Date(Date.now() + UPLOAD_LIMIT_MS);
  await db.fileDeletion.createMany({ data: keys.map((key) => ({ key, createdAt })) });
}

/** In the transaction that saves the picture: from now on its files stay. */
async function finishUpload(tx: Pick<Db, "fileDeletion">, keys: string[]): Promise<void> {
  await tx.fileDeletion.deleteMany({ where: { key: { in: keys } } });
}

/** After a failed upload. Files without a mark are left alone: the picture was saved after all, for
 *  example because only the answer of the database got lost. */
async function undoUpload(db: Db, storage: StorageProvider, keys: string[]): Promise<void> {
  const marked = await db.fileDeletion.findMany({ where: { key: { in: keys } }, select: { key: true } });
  await deleteFiles(db, storage, marked.map((file) => file.key));
}

/** Deletes all marked files whose time has come. What fails stays marked for the next run. */
export async function deleteMarkedFiles(db: Db, storage: StorageProvider): Promise<{ deleted: number; failed: number }> {
  const total = { deleted: 0, failed: 0 };
  let last = "";
  while (true) {
    const files = await db.fileDeletion.findMany({
      where: { key: { gt: last }, createdAt: { lte: new Date() } },
      orderBy: { key: "asc" },
      take: AT_ONCE,
      select: { key: true },
    });
    if (files.length === 0) return total;
    const failed = await deleteFiles(db, storage, files.map((file) => file.key));
    total.deleted += files.length - failed;
    total.failed += failed;
    if (failed === files.length) return total; // the storage is down: no use in trying the rest now
    last = files[files.length - 1].key;
  }
}

/** Files first, then their marks. Returns how many files could not be deleted. */
async function deleteFiles(db: Db, storage: StorageProvider, keys: string[]): Promise<number> {
  const results = await Promise.allSettled(keys.map((key) => storage.delete(key)));
  const gone = keys.filter((_, i) => results[i].status === "fulfilled");
  await db.fileDeletion.deleteMany({ where: { key: { in: gone } } });
  return keys.length - gone.length;
}
