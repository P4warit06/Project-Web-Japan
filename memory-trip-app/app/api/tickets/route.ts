import { getCurrentUser } from "@/features/auth/dal";
import { handleTicketUpload } from "@/features/bookings/http";
import { uploadLimiter } from "@/features/media/upload-limit";
import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";

export async function POST(request: Request) {
  return handleTicketUpload(request, { getUser: getCurrentUser, db, storage: getStorage(), limiter: uploadLimiter });
}
