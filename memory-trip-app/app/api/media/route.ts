import { getCurrentUser } from "@/features/auth/dal";
import { handleUpload } from "@/features/media/http";
import { db } from "@/lib/db";
import { DbRateLimiter } from "@/lib/security/shared-rate-limit";
import { getStorage } from "@/lib/storage";

// 30 uploads per person per 5 minutes.
const limiter = new DbRateLimiter(db, "upload", 30, 5 * 60_000);

export async function POST(request: Request) {
  return handleUpload(request, { getUser: getCurrentUser, db, storage: getStorage(), limiter });
}
