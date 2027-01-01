// Deleting stored photo files for good. The database and the storage cannot be changed in one step,
// so a file is first marked for deletion (table FileDeletion), in the same transaction that deletes
// its photo row. After that the file is deleted, and then its mark. A crash or a storage that is
// down can delay a deletion, but never forget it.
import { Prisma } from "@/app/generated/prisma/client";
import type { Db } from "@/lib/db-client";
import type { StorageProvider } from "@/lib/storage/types";

const AT_ONCE = 20;
const UPLOAD_LIMIT_MS = 60 * 60_000; // far longer than an upload can take

type PhotoFilter = { coupleSpaceId: string; id?: string | string[]; tripId?: string; uploadedById?: string };

/** Deletes photo rows and marks their files, in one statement: no row can go without its files.
 *  Call it in the transaction of the whole deletion. Returns the number of photos. */
export async function deletePhotoRows(tx: Pick<Db, "$queryRaw">, filter: PhotoFilter): Promise<number> {
  // The column names are the ones in the type above, never something from a request.
  const conditions = Object.entries(filter).map(([column, value]) =>
    Array.isArray(value)
      ? Prisma.sql`${Prisma.raw(`"${column}"`)} = ANY(${value})`
      : Prisma.sql`${Prisma.raw(`"${column}"`)} = ${value}`,
  );
  const [{ count }] = await tx.$queryRaw<{ count: number }[]>`
    WITH gone AS (
      DELETE FROM "MediaAsset" WHERE ${Prisma.join(conditions, " AND ")} RETURNING "storageKey", "thumbnailKey"
    ), marked AS (
      INSERT INTO "FileDeletion" ("key", "createdAt")
      SELECT unnest(ARRAY["storageKey", "thumbnailKey"]), ${new Date()} FROM gone
      ON CONFLICT ("key") DO NOTHING
    )
    SELECT count(*)::int AS "count" FROM gone`;
  return count;
}

/** Before the files of an upload are stored: marks them, in case the upload breaks off. The date in
 *  the future keeps everybody else away from them while it is running. */
export async function expectUpload(db: Pick<Db, "fileDeletion">, keys: string[]): Promise<void> {
  const createdAt = new Date(Date.now() + UPLOAD_LIMIT_MS);
  await db.fileDeletion.createMany({ data: keys.map((key) => ({ key, createdAt })) });
}

/** In the transaction that saves the photo: from now on its files stay. */
export async function finishUpload(tx: Pick<Db, "fileDeletion">, keys: string[]): Promise<void> {
  await tx.fileDeletion.deleteMany({ where: { key: { in: keys } } });
}

/** After a failed upload. Files without a mark are left alone: the photo was saved after all, for
 *  example because only the answer of the database got lost. */
export async function undoUpload(db: Db, storage: StorageProvider, keys: string[]): Promise<void> {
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
