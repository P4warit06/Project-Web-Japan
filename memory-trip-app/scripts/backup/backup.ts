// One backup is one folder: "database.dump" and "photos/", readable only by you.
import { existsSync } from "node:fs";
import { mkdir, readdir, rename, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { TABLES_WITH_FILES } from "@/features/media/tables";
import { LocalStorage } from "@/lib/storage/local";
import type { StorageProvider } from "@/lib/storage/types";
import { connectionEnv, postgres, rowsInDump } from "./postgres";

const DUMP = "database.dump";
const FINISHED = /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d$/;

const photosOf = (folder: string) => new LocalStorage(join(folder, "photos"));

/** Every photo and every picture of a ticket in the dump, also those in the bin: they can still come back. */
function picturesInDump(dump: string) {
  const [photos, ...others] = TABLES_WITH_FILES.map((table) => rowsInDump(dump, table));
  if (!photos) throw new Error("The dump has no photos table, so it is no backup of this app");
  return [photos, ...others].flatMap((rows) => rows ?? []); // an old backup does not know the others yet
}

/** Copies every photo the dump names, one at a time. A file with a wrong size is damaged: then the next
 *  source is asked. Returns the keys that no source has in one piece; a damaged file is still copied. */
async function copyPhotos(dump: string, sources: StorageProvider[], target: StorageProvider) {
  const files = picturesInDump(dump).flatMap(({ storageKey, thumbnailKey, sizeBytes, mimeType: type }) => [
    { key: storageKey, type, isWhole: (data: Buffer) => data.length === Number(sizeBytes) },
    { key: thumbnailKey, type, isWhole: (data: Buffer) => data.length > 0 }, // its size is not written down
  ]);
  const missing: string[] = [];
  for (const { key, type, isWhole } of files) {
    let best: Buffer | null = null;
    for (const source of sources) {
      if (best && isWhole(best)) break;
      best = (await source.get(key)) ?? best;
    }
    if (best) await target.put(key, best, type);
    if (!best || !isWhole(best)) missing.push(key);
  }
  return { files: files.length, missing };
}

function isInGitRepository(folder: string): boolean {
  return existsSync(join(folder, ".git")) || (dirname(folder) !== folder && isInGitRepository(dirname(folder)));
}

export async function backup(databaseUrl: string, storage: StorageProvider, parent: string, now = new Date()) {
  const connection = connectionEnv(databaseUrl);
  const to = resolve(parent);
  if (isInGitRepository(to)) throw new Error("Choose a folder outside the repository, so that a backup is never committed");
  await mkdir(to, { recursive: true, mode: 0o700 });
  const previous = (await readdir(to)).filter((name) => FINISHED.test(name)).sort().at(-1);
  // A photo never changes under its key, so what the last backup has need not be downloaded again.
  const sources = previous ? [photosOf(join(to, previous)), storage] : [storage];

  const folder = join(to, now.toISOString().slice(0, 19).replaceAll(":", "-"));
  const unfinished = `${folder}.unfinished`; // gets its real name at the end, so a cut-off run never looks like a backup
  await mkdir(unfinished, { mode: 0o700 });
  try {
    const dump = join(unfinished, DUMP);
    postgres("pg_dump", ["--format=custom", `--file=${dump}`], connection);
    const photos = await copyPhotos(dump, sources, photosOf(unfinished));
    await rename(unfinished, folder);
    return { folder, ...photos };
  } catch (error) {
    await rm(unfinished, { recursive: true, force: true });
    throw error;
  }
}

// A backup also brings back what people have ended since: sessions they signed out of, invites they took back,
// a request to delete the book, a chat they cleared. So nobody is signed in afterwards, no code and no request
// counts any more. Nothing old goes to the AI company, and everybody chooses again which memories may.
// A new random number, not one more: an old cookie could carry that one.
const FORGET_WHAT_HAS_ENDED = `
  set search_path = public;
  delete from "Invite";
  update "CoupleSpace" set "deletionRequestedById" = null, "deletionRequestedAt" = null;
  update "User" set "sessionVersion" = 1000000 + floor(random() * 1000000000)::int, "aiNoticeAt" = null;
  update "ChatMessage" set "forAi" = false;
  delete from "AiMemory";`;

export async function restore(databaseUrl: string, storage: StorageProvider, folder: string) {
  const connection = connectionEnv(databaseUrl);
  const tables = postgres("psql", ["-XAtc", "select count(*) from pg_tables where schemaname = 'public'"], connection);
  if (tables.trim() !== "0") throw new Error("This database is not empty. Restore into a new, empty one: nothing was changed");

  const dump = resolve(folder, DUMP);
  // Photos first: if that breaks off, the database is still empty and the same command works again.
  // Is one damaged in the backup? Then the storage may still have a good one: that must not be replaced.
  const photos = await copyPhotos(dump, [photosOf(resolve(folder)), storage], storage);
  // Programs from version 17 on begin with a setting that an older database does not know, and would stop there.
  // It is above all data, so the first one found is the right one.
  const sql = postgres("pg_restore", ["--no-owner", "--no-acl", "--file=-", dump]).replace("\nSET transaction_timeout = 0;", "");
  // All in one go: the data never comes back without ending what has ended.
  postgres("psql", ["-Xq", "--single-transaction", "--set=ON_ERROR_STOP=1", "--file=-"], connection, sql + FORGET_WHAT_HAS_ENDED);
  const people = postgres("psql", ["-XAtc", 'select "displayName" from "User" join "CoupleMember" on "userId" = "User"."id" order by "role"'], connection);
  return { ...photos, people: people.split("\n").filter(Boolean) };
}
