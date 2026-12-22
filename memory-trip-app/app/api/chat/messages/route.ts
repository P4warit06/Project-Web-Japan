import { getCurrentUser } from "@/features/auth/dal";
import { answerDeps } from "@/features/chat/deps";
import { handleSendMessage } from "@/features/chat/http";
import { getLocale } from "@/lib/i18n/server";

export async function POST(request: Request) {
  return handleSendMessage(request, { ...answerDeps, getUser: getCurrentUser, getLocale });
}
