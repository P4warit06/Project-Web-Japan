import { getCurrentUser } from "@/features/auth/dal";
import { handleUpload } from "@/features/media/http";
import { uploadLimiter } from "@/features/media/upload-limit";
import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";

export async function POST(request: Request) {
  return handleUpload(request, { getUser: getCurrentUser, db, storage: getStorage(), limiter: uploadLimiter });
}
