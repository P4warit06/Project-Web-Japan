// Decides the answer to one message. Pure (no database, no server-only), so the server and the
// static demo use the same rules in the same order: safety first, the bot second.
import { languageOf } from "@/lib/ai/language";
import type { ChatContext, ChatProvider, ChatTurn } from "@/lib/ai/provider";
import { crisisReply, detectCrisis, type ChatPlace } from "@/lib/security/crisis";
import type { Locale } from "@/lib/i18n/config";

export type Reply = { role: "assistant" | "system"; content: string };

/** How much of the conversation the bot sees. */
export const HISTORY_TURNS = 20;
const MAX_REPLY_LENGTH = 4000;

/** The fixed safety answer, or null when the message is an ordinary one. */
export function safetyReply(content: string, locale: Locale, place?: ChatPlace): Reply | null {
  const kind = detectCrisis(content);
  return kind ? { role: "system", content: crisisReply(kind, languageOf(content, locale), place) } : null;
}

export async function botReply(
  provider: ChatProvider,
  history: readonly ChatTurn[],
  content: string,
  ctx: ChatContext,
): Promise<Reply> {
  const text = (await provider.reply([...history.slice(-HISTORY_TURNS), { role: "user", content }], ctx)).trim();
  if (!text) throw new Error("The chat provider returned an empty reply");
  return { role: "assistant", content: text.slice(0, MAX_REPLY_LENGTH) };
}
