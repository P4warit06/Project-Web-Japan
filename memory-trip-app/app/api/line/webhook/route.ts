import { after } from "next/server";
import { answerDeps } from "@/features/chat/deps";
import { handleWebhook } from "@/features/line-bot/http";
import { usesRealAi } from "@/lib/ai/config";
import { db } from "@/lib/db";
import { DbRateLimiter } from "@/lib/security/shared-rate-limit";

// Seconds, including the work after the response. A reply token is worth nothing after a minute.
export const maxDuration = 60;

// 3 answers per hour for somebody who is not a member, then silence.
const strangers = new DbRateLimiter(db, "line-stranger", 3, 60 * 60_000);

export async function POST(request: Request) {
  return handleWebhook(request, { ...answerDeps, strangers, realAi: usesRealAi(), env: process.env, later: after });
}
