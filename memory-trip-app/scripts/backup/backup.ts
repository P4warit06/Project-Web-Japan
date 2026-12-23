// One backup is one folder: "database.dump" and "photos/", readable only by you.
import { existsSync } from "node:fs";
import { mkdir, readdir, rename, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { LocalStorage } from "@/lib/storage/local";
import type { StorageProvider } from "@/lib/storage/types";
import { connectionEnv, postgres, rowsInDump } from "./postgres";

const DUMP = "database.dump";
const FINISHED = /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d$/;

const photosOf = (folder: string) => new LocalStorage(join(folder, "photos"));

/** Copies every photo the dump names, one at a time. Returns the keys that no source has. */
async function copyPhotos(dump: string, sources: StorageProvider[], target: StorageProvider) {
  const files = rowsInDump(dump, "MediaAsset").flatMap((row) => [row.storageKey, row.thumbnailKey].map((key) => ({ key, type: row.mimeType })));
  const missing: string[] = [];
  for (const { key, type } of files) {
    let data: Buffer | null = null;
    for (const source of sources) data ??= await source.get(key);
    if (data) await target.put(key, data, type);
    else missing.push(key);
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

export async function restore(databaseUrl: string, storage: StorageProvider, folder: string) {
  const connection = connectionEnv(databaseUrl);
  const tables = postgres("psql", ["-XAtc", "select count(*) from pg_tables where schemaname = 'public'"], connection);
  if (tables.trim() !== "0") throw new Error("This database is not empty. Restore into a new, empty one: nothing was changed");

  const dump = resolve(folder, DUMP);
  // Photos first: if that breaks off, the database is still empty and the same command works again.
  const photos = await copyPhotos(dump, [photosOf(resolve(folder))], storage);
  postgres("pg_restore", ["--single-transaction", "--exit-on-error", "--no-owner", "--no-acl", `--dbname=${connection.PGDATABASE}`, dump], connection);
  return photos;
}
