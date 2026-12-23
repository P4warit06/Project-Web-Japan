import { getCurrentUser } from "@/features/auth/dal";
import { handleExport } from "@/features/privacy/http";
import { db } from "@/lib/db";
import { getLocale } from "@/lib/i18n/server";
import { DbRateLimiter } from "@/lib/security/shared-rate-limit";
import { getStorage } from "@/lib/storage";

// Seconds, the most that Vercel's free plan allows. Sending the file counts too:
// https://vercel.com/docs/functions/configuring-functions/duration
// The size of a streamed answer is not limited: https://vercel.com/docs/functions/limitations
export const maxDuration = 300;

const limiter = (limit: number) => new DbRateLimiter(db, "export", limit, 60 * 60_000);

export async function POST(request: Request) {
  return handleExport(request, { getUser: getCurrentUser, getLocale, db, storage: getStorage(), limiter });
}
