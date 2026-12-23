// Settings of the scripts: a database and a photo storage that do not belong together must never
// meet, or a script would look for the photos in the wrong place and forget them.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isOnThisComputer } from "@/lib/storage/where";
import { databaseAndStorage, readSettings } from "@/scripts/settings";

const REMOTE = "postgresql://u:p@ep-1-pooler.neon.tech/db";
const HERE = "postgresql://u:p@localhost:5432/db";
const R2 = { STORAGE_PROVIDER: "r2", R2_ACCOUNT_ID: "a", R2_ACCESS_KEY_ID: "b", R2_SECRET_ACCESS_KEY: "c", R2_BUCKET: "d" };

let dir: string;
let file: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "mt-settings-"));
  file = join(dir, "env");
  writeFileSync(file, `DATABASE_URL="${HERE}"\nSTORAGE_PROVIDER="local"\n`);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("readSettings", () => {
  it("takes everything from the file, and nothing from the command line", () => {
    expect(readSettings(file, { R2_BUCKET: "other" } as unknown as NodeJS.ProcessEnv)).toEqual({ DATABASE_URL: HERE, STORAGE_PROVIDER: "local" });
  });
  it("refuses a database or a storage in front of the command that differs from the file", () => {
    expect(() => readSettings(file, { DATABASE_URL: REMOTE } as unknown as NodeJS.ProcessEnv)).toThrow(/DATABASE_URL is also set/);
    expect(() => readSettings(file, { STORAGE_PROVIDER: "r2" } as unknown as NodeJS.ProcessEnv)).toThrow(/STORAGE_PROVIDER is also set/);
    expect(() => readSettings(file, { DATABASE_URL: HERE } as unknown as NodeJS.ProcessEnv)).not.toThrow();
  });
  it("refuses it too when the file does not name a database, and never prints the address", () => {
    writeFileSync(file, "STORAGE_PROVIDER=local");
    expect(() => readSettings(file, { DATABASE_URL: REMOTE } as unknown as NodeJS.ProcessEnv)).toThrow(/^DATABASE_URL is also set outside "[^"]+", with another value\. Put all/);
  });
  it("says so when the file is not there", () => {
    expect(() => readSettings(join(dir, "nothing"), {} as NodeJS.ProcessEnv)).toThrow(/Cannot read/);
  });
});

describe("databaseAndStorage", () => {
  it.each([
    ["a storage on this computer with a database elsewhere", { DATABASE_URL: REMOTE, STORAGE_PROVIDER: "local" }, /not on this computer/],
    ["the same, hidden behind ?host=", { DATABASE_URL: `${HERE}?host=ep-1.neon.tech`, STORAGE_PROVIDER: "local" }, /not on this computer/],
    ["no storage", { DATABASE_URL: REMOTE }, /STORAGE_PROVIDER must be/],
    ["an unknown storage", { DATABASE_URL: HERE, STORAGE_PROVIDER: "s3" }, /STORAGE_PROVIDER must be/],
    ["no database", { STORAGE_PROVIDER: "local" }, /DATABASE_URL is missing/],
    ["half of the R2 settings", { DATABASE_URL: REMOTE, STORAGE_PROVIDER: "r2" }, /R2_ACCOUNT_ID/],
  ])("refuses %s", (_, settings, message) => {
    expect(() => databaseAndStorage(settings as Record<string, string>)).toThrow(message);
  });
  it("accepts what belongs together", () => {
    expect(databaseAndStorage({ DATABASE_URL: HERE, STORAGE_PROVIDER: "local" }).databaseUrl).toBe(HERE);
    expect(databaseAndStorage({ DATABASE_URL: REMOTE, ...R2 }).databaseUrl).toBe(REMOTE);
  });
});

it("isOnThisComputer", () => {
  expect([HERE, "http://127.0.0.1:3000", "postgresql://u:p@[::1]/db"].every(isOnThisComputer)).toBe(true);
  expect([REMOTE, "", "localhost", "https://localhost.example.org"].some(isOnThisComputer)).toBe(false);
});
