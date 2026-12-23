import { after } from "next/server";
import { getCurrentUser } from "@/features/auth/dal";
import { answerDeps } from "@/features/chat/deps";
import { handleSendMessage } from "@/features/chat/http";
import { getLocale } from "@/lib/i18n/server";

/** Seconds. A real AI may take 25 (lib/ai/anthropic.ts), and a host may stop a request sooner by default. */
export const maxDuration = 60;

export async function POST(request: Request) {
  return handleSendMessage(request, { ...answerDeps, getUser: getCurrentUser, getLocale, keepAlive: after });
}
