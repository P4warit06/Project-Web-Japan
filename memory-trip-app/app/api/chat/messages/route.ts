import { getCurrentUser } from "@/features/auth/dal";
import { handleSendMessage } from "@/features/chat/http";
import { getChatProvider } from "@/lib/ai";
import { db } from "@/lib/db";
import { getLocale } from "@/lib/i18n/server";
import { RateLimiter } from "@/lib/security/rate-limit";

// 20 messages per person per minute (best effort per server instance).
const limiter = new RateLimiter(20, 60_000);

export async function POST(request: Request) {
  return handleSendMessage(request, {
    getUser: getCurrentUser,
    getLocale,
    getProvider: getChatProvider,
    db,
    limiter,
  });
}
