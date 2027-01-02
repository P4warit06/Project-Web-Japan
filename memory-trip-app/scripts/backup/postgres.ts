// Starts PostgreSQL's own programs. They get the connection through their environment: an argument, with the
// password in it, could be read by every user of the computer in the list of running programs.
// https://www.postgresql.org/docs/current/libpq-envars.html
import { execFileSync } from "node:child_process";

export function connectionEnv(databaseUrl: string): Record<string, string> {
  const { hostname, port, username, password, pathname, searchParams } = new URL(databaseUrl);
  const settings = {
    PGHOST: hostname,
    PGPORT: port,
    PGUSER: decodeURIComponent(username),
    PGPASSWORD: decodeURIComponent(password),
    PGDATABASE: decodeURIComponent(pathname.slice(1)),
    // Neon's addresses ask for both: an encrypted connection, and proof that the server is the real one.
    PGSSLMODE: searchParams.get("sslmode") ?? "",
    PGCHANNELBINDING: searchParams.get("channel_binding") ?? "",
  };
  return Object.fromEntries(Object.entries(settings).filter(([, value]) => value !== ""));
}

export function postgres(program: "pg_dump" | "pg_restore" | "psql", args: string[], connection: Record<string, string> = {}, input = ""): string {
  try {
    return execFileSync(program, args, { env: { ...process.env, ...connection }, encoding: "utf8", maxBuffer: Infinity, input, stdio: ["pipe", "pipe", "inherit"] });
  } catch (error) {
    const notInstalled = (error as NodeJS.ErrnoException).code === "ENOENT";
    throw new Error(notInstalled ? `${program} is not installed (docs/DEPLOY.md, "Backups")` : `${program} failed, see above`);
  }
}

/** The rows of one table, read from a dump instead of the database: so they are exactly what the backup holds.
 *  Null: the dump has no such table. */
export function rowsInDump(dump: string, table: string): Record<string, string>[] | null {
  const lines = postgres("pg_restore", ["--data-only", `--table=${table}`, "--file=-", dump]).split("\n");
  const start = lines.findIndex((line) => line.startsWith(`COPY public."${table}" (`));
  if (start < 0) return null;
  const columns = lines[start].replace(/^.*?\((.*)\).*$/, "$1").replaceAll('"', "").split(", ");
  return lines
    .slice(start + 1, lines.indexOf("\\.", start))
    .map((line) => Object.fromEntries(line.split("\t").map((value, i) => [columns[i], value])));
}
