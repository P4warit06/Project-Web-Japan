import { getCurrentUser } from "@/features/auth/dal";
import { handleSaveTrip } from "@/features/offline/http";
import { db } from "@/lib/db";
import { getLocale } from "@/lib/i18n/server";
import { DbRateLimiter } from "@/lib/security/shared-rate-limit";
import { getStorage } from "@/lib/storage";
import { getTimeZone } from "@/lib/today";

export const maxDuration = 60; // seconds

// Each time reads up to 200 photos.
const limiter = new DbRateLimiter(db, "saved-trip", 20, 60 * 60_000);

export async function POST(request: Request, ctx: { params: Promise<{ tripId: string }> }) {
  const { tripId } = await ctx.params;
  return handleSaveTrip(request, tripId, { getUser: getCurrentUser, getLocale, getTimeZone, db, storage: getStorage(), limiter });
}
