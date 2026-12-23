// The settings of a script that works on a book: which database, which photo storage.
//
// All of them come from ONE file. A database from the command line together with a storage from
// .env.local would look for the photos in the wrong place, find nothing, and call that "deleted".
import { config } from "dotenv";
import { createR2Storage } from "../lib/storage/r2";
import { LocalStorage } from "../lib/storage/local";
import type { StorageProvider } from "../lib/storage/types";

export type Settings = Record<string, string>;

/** Throws if the file cannot be read, or if the command line says something else than the file. */
export function readSettings(file = ".env.local", shell: NodeJS.ProcessEnv = process.env): Settings {
  const { parsed, error } = config({ path: file, processEnv: {}, quiet: true });
  if (error || !parsed) throw new Error(`Cannot read the settings file "${file}".`);
  const different = ["DATABASE_URL", ...Object.keys(parsed)].find((name) => shell[name] && shell[name] !== parsed[name]);
  if (different) {
    throw new Error(`${different} is also set outside "${file}", with another value. Put all settings into one file and use --env-file <file>.`);
  }
  return parsed;
}

export function isOnThisComputer(url: string): boolean {
  if (!URL.canParse(url)) return false;
  const { hostname, searchParams } = new URL(url);
  // "?host=" in a database address wins over the host in front of it.
  return ["localhost", "127.0.0.1", "[::1]"].includes(hostname) && !searchParams.has("host");
}

/** The database and the storage that belong together. Throws if they cannot. */
export function databaseAndStorage(settings: Settings): { databaseUrl: string; storage: StorageProvider } {
  const { DATABASE_URL: databaseUrl = "", STORAGE_PROVIDER: provider } = settings;
  if (!URL.canParse(databaseUrl)) throw new Error("DATABASE_URL is missing or is not an address.");
  if (provider === "r2") return { databaseUrl, storage: createR2Storage(settings as unknown as NodeJS.ProcessEnv) };
  if (provider !== "local") throw new Error('STORAGE_PROVIDER must be "r2" or "local".');
  if (!isOnThisComputer(databaseUrl)) {
    throw new Error("The database is not on this computer, but STORAGE_PROVIDER is \"local\": its photos are somewhere else.");
  }
  return { databaseUrl, storage: new LocalStorage() };
}
