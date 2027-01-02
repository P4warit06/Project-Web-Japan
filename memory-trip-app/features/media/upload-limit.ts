import "server-only";
import { db } from "@/lib/db";
import { DbRateLimiter } from "@/lib/security/shared-rate-limit";

/** 30 uploads per person per 5 minutes: photos and tickets together. */
export const uploadLimiter = new DbRateLimiter(db, "upload", 30, 5 * 60_000);
