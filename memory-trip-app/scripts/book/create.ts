// Makes the book and prints the invite code for its first person. Nobody can sign in before this.
//   npm run book:create -- --name "Our trips"
// For the real site, put DATABASE_URL in front of the command (docs/LINE-SETUP.md).
import { parseArgs } from "node:util";
import { config } from "dotenv";
import { openBook } from "@/features/invite/core";
import { createPrismaClient } from "@/lib/db-client";

// Does not replace variables that are already set on the command line.
config({ path: [".env.local", ".env"], quiet: true });

const MAX_NAME_LENGTH = 80;

function readName(): string | null {
  const { values, positionals } = parseArgs({ options: { name: { type: "string" } }, strict: false });
  if (positionals.length > 0) return null; // the quotes are missing: only the first word would be the name
  const name = typeof values.name === "string" ? values.name.trim() : "";
  return name && name.length <= MAX_NAME_LENGTH ? name : null;
}

async function main(): Promise<number> {
  const name = readName();
  if (!name) {
    console.error(`Give the book a name (at most ${MAX_NAME_LENGTH} characters):\n  npm run book:create -- --name "Our trips"`);
    return 1;
  }
  const db = createPrismaClient();
  try {
    const invite = await openBook(db, name);
    if (!invite) {
      console.error("There is a book already, and somebody is in it. This app is for one couple, so nothing was changed.");
      return 1;
    }
    console.log(`The book "${name}" is ready. Your invite code:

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
