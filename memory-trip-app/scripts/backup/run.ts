// Makes or restores a backup of the database and all photos (docs/DEPLOY.md, "Backups").
//   npm run backup -- --to ~/memory-trip-backups --env-file .env.backup
//   npm run backup:restore -- --from ~/memory-trip-backups/2026-12-23T20-15-00 --env-file .env.restore
// Without --env-file it uses .env.local. Exit code 1 if anything is missing or fails.
import { parseArgs } from "node:util";
import { databaseAndStorage, readSettings } from "../settings";
import { backup, restore } from "./backup";

const USAGE = "Use: npm run backup -- --to <folder>   or: npm run backup:restore -- --from <folder of one backup>";

function report({ files, missing }: { files: number; missing: string[] }) {
  console.log(`Photo files (each photo has two): ${files - missing.length} of ${files}`);
  if (missing.length === 0) return;
  console.error(`Missing or damaged, although the database names them:\n  ${missing.join("\n  ")}`);
  process.exitCode = 1;
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { to: { type: "string" }, from: { type: "string" }, "env-file": { type: "string" } } });
  const settings = readSettings(values["env-file"]);
  const DATABASE_URL = settings.DIRECT_URL || settings.DATABASE_URL; // pg_dump does not work through Neon's pooler
  const { databaseUrl, storage } = databaseAndStorage({ ...settings, DATABASE_URL });
  console.log(`Database: ${new URL(databaseUrl).host}, photos: ${settings.STORAGE_PROVIDER}`);

  if (positionals[0] === "create" && values.to) {
    const { folder, ...photos } = await backup(databaseUrl, storage, values.to);
    console.log(`Backup: ${folder}`);
    report(photos);
  } else if (positionals[0] === "restore" && values.from) {
    const { people, ...photos } = await restore(databaseUrl, storage, values.from);
    console.log(`The database is restored. In the book: ${people.join(", ") || "nobody"}. Everybody has to sign in again.
Has one of them left since the backup? Take them out before the site uses this database: npm run book:remove (docs/DEPLOY.md, "Restore").`);
    report(photos);
  } else throw new Error(USAGE);
}

main().catch((error: unknown) => {
  // The message only: the error object of a mistyped address contains the address, with its password.
  console.error(error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
});
