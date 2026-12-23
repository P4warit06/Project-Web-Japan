// Deletes the photo files that are marked for deletion but still stored, for example because the
// storage was down. The app does the same after every deletion, so this is only needed when nobody
// deletes anything for a while. Files that belong to a photo are never touched.
//   npm run files:cleanup -- --env-file .env.vercel.production
// Without --env-file it uses .env.local. Exit code 1 if some files are still there.
import { config } from "dotenv";

const at = process.argv.indexOf("--env-file");
config(at > 0 ? { path: process.argv[at + 1], override: true, quiet: true } : { path: [".env.local", ".env"], quiet: true });

async function main() {
  const { createPrismaClient } = await import("../lib/db-client");
  const { getStorage } = await import("../lib/storage");
  const { deleteMarkedFiles } = await import("../features/media/files");
  const db = createPrismaClient();
  try {
    console.log(`Database: ${new URL(process.env.DATABASE_URL!).host}, storage: ${process.env.STORAGE_PROVIDER ?? "local"}`);
    const { deleted, failed } = await deleteMarkedFiles(db, getStorage());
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
