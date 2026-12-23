import { handleDailyCleanup } from "@/features/privacy/daily";
import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";

// Seconds, the most that Vercel's free plan allows.
export const maxDuration = 300;

// Vercel calls this once a day (vercel.json) and proves who it is with CRON_SECRET:
// https://vercel.com/docs/cron-jobs/manage-cron-jobs
export async function GET(request: Request) {
  return handleDailyCleanup(request, { db, getStorage, secret: process.env.CRON_SECRET });
}
