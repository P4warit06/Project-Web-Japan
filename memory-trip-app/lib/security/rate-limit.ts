// Rate limits: at most `limit` calls per key in a fixed window of time.
export interface RateLimiter {
  /** Counts one call and says whether it is still within the limit. */
  allow(key: string): Promise<boolean>;
}

type Bucket = { count: number; resetAt: number };

/** Counts in this process only. For tests; the app uses DbRateLimiter (shared-rate-limit.ts). */
export class MemoryRateLimiter implements RateLimiter {
  private readonly buckets = new Map<string, Bucket>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  async allow(key: string): Promise<boolean> {
    const now = Date.now();
    const bucket = this.buckets.get(key);
    if (bucket && bucket.resetAt > now) {
      bucket.count += 1;
      return bucket.count <= this.limit;
    }
    this.buckets.set(key, { count: 1, resetAt: now + this.windowMs });
    return this.limit >= 1;
  }
}
