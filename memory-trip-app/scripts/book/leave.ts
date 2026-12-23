import { deleteMarkedFiles } from "@/features/media/files";
import { leaveBookFor } from "@/features/privacy/core";
import type { Db } from "@/lib/db-client";
import type { StorageProvider } from "@/lib/storage/types";

/** The same as "Leave the book" in the settings, for a person who cannot or need not do it. Throws, and
 *  changes nothing, unless exactly one of the two people has this name. */
export async function leaveByName(db: Db, storage: StorageProvider, name: string, deleteMyPhotos: boolean) {
  const members = await db.coupleMember.findMany({
    select: { userId: true, coupleSpaceId: true, user: { select: { displayName: true } } },
  });
  const [person, another] = members.filter(({ user }) => user.displayName.trim() === name.trim());
  if (!person) throw new Error(`Nobody has this name. In the book: ${members.map(({ user }) => user.displayName).join(", ")}`);
  if (another) throw new Error("Both people have this name. Nothing was changed.");
  if ((await leaveBookFor(db, person, { alone: false, deleteMyPhotos })) !== "left") {
    throw new Error("Nobody else is in the book. Nothing was changed.");
  }
  return deleteMarkedFiles(db, storage);
}
