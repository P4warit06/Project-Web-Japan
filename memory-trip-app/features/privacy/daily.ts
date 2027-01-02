// Once a day: finish what a deletion could not finish, and forget what is too old. Usually the next
// thing somebody does in the app takes care of that. But after the whole book was deleted there is
// nobody left to do anything, and its photos must still go.
import { forgetOldEntries } from "@/features/audit/core";
import { emptyOldBins } from "@/features/bin/core";
import { deleteMarkedFiles } from "@/features/media/files";
import type { Db } from "@/lib/db-client";
import { hasBearer } from "@/lib/security/bearer";
import { describeError } from "@/lib/security/error-report";
import type { StorageProvider } from "@/lib/storage/types";

type DailyDeps = { db: Db; getStorage: () => StorageProvider; secret: string | undefined };

/** Answers and logs only with numbers: an id or a file name belongs to somebody. */
export async function handleDailyCleanup(request: Request, { db, getStorage, secret }: DailyDeps): Promise<Response> {
  if (!hasBearer(request, secret)) return Response.json({ ok: false }, { status: 401 });
  try {
    await forgetOldRows(db);
    const { deleted, failed } = await deleteMarkedFiles(db, getStorage());
    if (failed) console.error(`daily clean-up: ${failed} stored file(s) could not be deleted yet, they stay marked`);
    return Response.json({ ok: failed === 0, deleted, failed }, { status: failed === 0 ? 200 : 500 });
  } catch (err) {
    console.error("daily clean-up failed:", describeError(err));
    return Response.json({ ok: false }, { status: 500 });
  }
}

async function forgetOldRows(db: Db): Promise<void> {
  const now = new Date();
  await db.invite.deleteMany({ where: { expiresAt: { lte: now } } }); // may name who asked to join
  await db.rateLimit.deleteMany({ where: { resetAt: { lte: now } } }); // the keys name who did something
  await forgetOldEntries(db);
  await emptyOldBins(db);
}
