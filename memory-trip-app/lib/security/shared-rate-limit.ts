// The limiter the app uses: the same fixed window as MemoryRateLimiter, but counted in PostgreSQL,
// so all server instances share one count (on serverless every instance has its own memory).
import type { Db } from "@/lib/db-client";
import type { RateLimiter } from "./rate-limit";

export class DbRateLimiter implements RateLimiter {
  constructor(
    private readonly db: Db,
    /** Keeps the counters of different limits apart, e.g. "chat". */
    private readonly name: string,
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  async allow(key: string): Promise<boolean> {
    const now = new Date();
    const resetAt = new Date(now.getTime() + this.windowMs);
    // Counting and reading are one statement: two calls at once cannot both take the last place.
    const [{ count }] = await this.db.$queryRaw<{ count: number }[]>`
      INSERT INTO "RateLimit" ("key", "count", "resetAt")
      VALUES (${`${this.name}:${key}`}, 1, ${resetAt})
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN "RateLimit"."resetAt" <= ${now} THEN 1 ELSE "RateLimit"."count" + 1 END,
        "resetAt" = CASE WHEN "RateLimit"."resetAt" <= ${now} THEN ${resetAt} ELSE "RateLimit"."resetAt" END
      RETURNING "count"`;
    // A new window is a good moment to throw away the counters that have run out.
    if (count === 1) await this.db.rateLimit.deleteMany({ where: { resetAt: { lte: now } } });
    return count <= this.limit;
  }
}
