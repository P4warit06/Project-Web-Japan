import "server-only";
import { getChatProvider } from "@/lib/ai";
import { usesRealAi } from "@/lib/ai/config";
import { db } from "@/lib/db";
import { DbRateLimiter } from "@/lib/security/shared-rate-limit";
import type { AnswerDeps } from "./answer";

/** What answerMessage needs in the running app. The chat page and the LINE bot share it, so a
 *  person's messages are counted together wherever they write: 20 per minute, and 200 per day to
 *  an AI that costs money. */
export const answerDeps: AnswerDeps = {
  db,
  limiter: new DbRateLimiter(db, "chat", 20, 60_000),
  dailyLimiter: new DbRateLimiter(db, "chat-day", 200, 24 * 60 * 60_000),
  getProvider: getChatProvider,
  realAi: usesRealAi(),
};
