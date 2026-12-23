// Deletes the photo files that are marked for deletion but still stored, for example because the
// storage was down. The app does the same after every deletion and once a day, so this is only for
// somebody who does not want to wait. Files that belong to a photo are never touched.
//   npm run files:cleanup -- --env-file .env.vercel.production
// Without --env-file it uses .env.local. Exit code 1 if some files are still there.
import { parseArgs } from "node:util";
import { deleteMarkedFiles } from "../features/media/files";
import { createPrismaClient } from "../lib/db-client";
import { databaseAndStorage, readSettings } from "./settings";

async function main() {
  // Throws on anything it does not know, for example a mistyped option.
  const { values } = parseArgs({ options: { "env-file": { type: "string" } } });
  const settings = readSettings(values["env-file"]);
  const { databaseUrl, storage } = databaseAndStorage(settings);
  console.log(`Database: ${new URL(databaseUrl).host}, storage: ${settings.STORAGE_PROVIDER}`);

  const db = createPrismaClient(databaseUrl);
  try {
    const { deleted, failed } = await deleteMarkedFiles(db, storage);
    console.log(`Deleted: ${deleted}. Not possible now: ${failed}.`);
    if (failed > 0) {
      console.log("They stay marked. Check the storage with: npm run preflight -- --live");
      process.exitCode = 1;
    }
  } finally {
    await db.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
