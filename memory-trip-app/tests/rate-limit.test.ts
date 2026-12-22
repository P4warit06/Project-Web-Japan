// Both limiters must follow the same rules; the one in the database must also hold under load.
import { beforeEach, describe, expect, it } from "vitest";
import { clientKey, hashedKey } from "@/lib/security/client-key";
import { MemoryRateLimiter, type RateLimiter } from "@/lib/security/rate-limit";
import { DbRateLimiter } from "@/lib/security/shared-rate-limit";
import { resetDb, testDb } from "./support/db";

const db = testDb();
beforeEach(() => resetDb(db));

const MINUTE = 60_000;
const calls = async (limiter: RateLimiter, n: number, key = "alex") => {
  const results: boolean[] = [];
  for (let i = 0; i < n; i++) results.push(await limiter.allow(key));
  return results;
};

describe.each([
  ["in memory", (limit: number, ms: number) => new MemoryRateLimiter(limit, ms)],
  ["in the database", (limit: number, ms: number) => new DbRateLimiter(db, "test", limit, ms)],
])("rate limiter %s", (_name, make) => {
  it("allows up to the limit, then refuses", async () => {
    expect(await calls(make(3, MINUTE), 5)).toEqual([true, true, true, false, false]);
    expect(await calls(make(0, MINUTE), 1, "nobody")).toEqual([false]);
  });

  it("counts every key on its own", async () => {
    const limiter = make(1, MINUTE);
    expect(await calls(limiter, 2, "alex")).toEqual([true, false]);
    expect(await calls(limiter, 2, "sam")).toEqual([true, false]);
  });

  it("starts again after the window", async () => {
    const limiter = make(1, 150);
    expect(await calls(limiter, 2)).toEqual([true, false]);
    await new Promise((done) => setTimeout(done, 200));
    expect(await calls(limiter, 2)).toEqual([true, false]);
  });
});

describe("the limiter in the database", () => {
  it("is shared: two server instances count together, two different limits do not", async () => {
    const [one, two] = [new DbRateLimiter(db, "chat", 2, MINUTE), new DbRateLimiter(db, "chat", 2, MINUTE)];
    expect([await one.allow("alex"), await two.allow("alex"), await one.allow("alex")]).toEqual([true, true, false]);
    expect(await new DbRateLimiter(db, "upload", 2, MINUTE).allow("alex")).toBe(true);
  });

  it("never lets extra calls through when they all arrive at once", async () => {
    const limiter = new DbRateLimiter(db, "chat", 5, MINUTE);
    const results = await Promise.all(Array.from({ length: 30 }, () => limiter.allow("alex")));
    expect(results.filter(Boolean)).toHaveLength(5);
  });

  it("throws old counters away and keeps the running ones", async () => {
    const limiter = new DbRateLimiter(db, "chat", 5, MINUTE);
    await calls(limiter, 1, "old");
    await db.rateLimit.updateMany({ data: { resetAt: new Date(0) } });
    await calls(limiter, 1, "running");
    await calls(limiter, 1, "new");
    expect((await db.rateLimit.findMany()).map((r) => r.key).sort()).toEqual(["chat:new", "chat:running"]);
  });
});

describe("clientKey", () => {
  const from = (ip?: string) => new Request("http://app.test", ip ? { headers: { "x-forwarded-for": ip } } : undefined);

  it("is stable per address, differs between addresses, and hides the address", () => {
    const key = clientKey(from("203.0.113.7"), "secret");
    expect(key).toBe(clientKey(from("203.0.113.7, 10.0.0.1"), "secret"));
    expect(key).not.toBe(clientKey(from("203.0.113.8"), "secret"));
    expect(key).not.toBe(clientKey(from("203.0.113.7"), "another secret"));
    expect(key).not.toContain("203");
    expect(clientKey(from(), "secret")).toBeTruthy();
  });

  it("keeps an address and a LINE user with the same text apart", () => {
    expect(hashedKey("ip", "x", "secret")).not.toBe(hashedKey("line-user", "x", "secret"));
  });

  it("refuses to work without a secret, because then the address could be guessed", () => {
    expect(() => clientKey(from("203.0.113.7"), "")).toThrow(/SESSION_SECRET/);
  });
});
