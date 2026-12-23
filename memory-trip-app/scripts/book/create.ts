// Makes the book and prints the invite code for its first person. Nobody can sign in before this.
//   npm run book:create -- --name "Our trips"
//   npm run book:create -- --env-file .env.vercel.production --name "Our trips"   (the real site)
// Without --env-file it uses DATABASE_URL, or else .env.local. See docs/LINE-SETUP.md.
import { parseArgs } from "node:util";
import { config } from "dotenv";
import { openBook } from "@/features/invite/core";
import { createPrismaClient } from "@/lib/db-client";

const MAX_NAME_LENGTH = 80;
const USAGE = `Give the book a name (at most ${MAX_NAME_LENGTH} characters), in quotes:
  npm run book:create -- --name "Our trips"
For the real site, also name the file with its DATABASE_URL:
  npm run book:create -- --env-file .env.vercel.production --name "Our trips"`;

/** What was typed, or null if it makes no sense: an unknown option, missing quotes, no name. */
function readArguments(): { name: string; envFile?: string } | null {
  try {
    const { values } = parseArgs({ options: { name: { type: "string" }, "env-file": { type: "string" } } });
    const name = values.name?.trim() ?? "";
    return name && name.length <= MAX_NAME_LENGTH ? { name, envFile: values["env-file"] } : null;
  } catch {
    return null;
  }
}

/** With a file only that file counts. Falling back to another database would be a nasty surprise. */
function databaseUrl(envFile?: string): string | undefined {
  if (envFile) return config({ path: envFile, processEnv: {}, quiet: true }).parsed?.DATABASE_URL;
  config({ path: [".env.local", ".env"], quiet: true }); // does not replace what is set already
  return process.env.DATABASE_URL;
}

async function main(): Promise<number> {
  const args = readArguments();
  if (!args) {
    console.error(USAGE);
    return 1;
  }
  const url = databaseUrl(args.envFile);
  if (!url) {
    console.error(`There is no DATABASE_URL in ${args.envFile ?? ".env.local"}, or no such file. Nothing was changed.`);
    return 1;
  }
  console.log(`Database: ${new URL(url).host}`); // the host only: the rest holds the password

  const db = createPrismaClient(url);
  try {
    const invite = await openBook(db, args.name);
    if (!invite) {
      console.error("There is a book already, and somebody is in it. This app is for one couple, so nothing was changed.");
      return 1;
    }
    console.log(`The book "${args.name}" is ready. Your invite code:

  ${invite.code}

It works once, until ${invite.expiresAt.toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" })}.
Open the app in LINE and enter it. It is not shown again: if you lose it, run this command again for a new one.`);
    return 0;
  } finally {
    await db.$disconnect();
  }
}

main().then(
  (code) => (process.exitCode = code),
  (err: unknown) => {
    // Never the message: it can contain the address of the database.
    console.error(`Could not make the book (${err instanceof Error ? err.name : "unknown error"}).`);
    console.error("Check DATABASE_URL, and that the database has its tables (npm run db:deploy).");
    process.exitCode = 1;
  },
);
