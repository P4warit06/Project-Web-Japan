// Takes a person out of a restored book who had left it after the backup (docs/DEPLOY.md, "Restore").
//   npm run book:remove -- --name "Sam" --env-file .env.restore
//   npm run book:remove -- --name "Sam" --delete-photos --env-file .env.restore   (also the photos they added)
// Without --env-file it uses .env.local. Exit code 1 if anything fails.
import { parseArgs } from "node:util";
import { createPrismaClient } from "@/lib/db-client";
import { databaseAndStorage, readSettings } from "../settings";
import { leaveByName } from "./leave";

async function main() {
  const { values } = parseArgs({ options: { name: { type: "string" }, "delete-photos": { type: "boolean" }, "env-file": { type: "string" } } });
  if (!values.name) throw new Error('Use: npm run book:remove -- --name "<the name in the book>" --env-file .env.restore');
  const settings = readSettings(values["env-file"]);
  const { databaseUrl, storage } = databaseAndStorage({ ...settings, DATABASE_URL: settings.DIRECT_URL || settings.DATABASE_URL });
  console.log(`Database: ${new URL(databaseUrl).host}, photos: ${settings.STORAGE_PROVIDER}`);

  const db = createPrismaClient(databaseUrl);
  try {
    const { deleted, failed } = await leaveByName(db, storage, values.name, values["delete-photos"] ?? false);
    console.log(`${values.name} is not in the book any more. Photo files deleted: ${deleted}.`);
    if (failed > 0) console.log(`Not possible now: ${failed}. The site tries again every day.`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  // Never the message of the database: it can contain its address.
  const known = error instanceof Error && !("code" in error) && !error.name.startsWith("Prisma");
  console.error(known ? error.message : `Failed (${error instanceof Error ? error.name : "unknown error"}). Nothing was changed.`);
  process.exitCode = 1;
});
