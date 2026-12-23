// Decides the answer to one message. Pure (no database, no server-only), so the server and the
// static demo use the same rules in the same order: safety first, the bot second.
import { languageOf } from "@/lib/ai/language";
import { AiError, type ChatContext, type ChatProvider, type ChatTurn } from "@/lib/ai/provider";
import { markedDanger, withoutMarker } from "@/lib/ai/safety-marker";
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
  place?: ChatPlace,
): Promise<Reply> {
  const turns: ChatTurn[] = [...history.slice(-HISTORY_TURNS), { role: "user", content }];
  const show = ctx.onText && withoutMarker(ctx.onText);
  let written = "";
  const onText = (piece: string) => {
    written += piece;
    show?.(piece);
  };
  const answer = await provider.reply(turns, { ...ctx, onText }).catch((err: unknown) => {
    if (markedDanger(written)) return written; // it broke off, but what matters had already arrived
    throw err;
  });
  const text = answer.trim();
  if (!text) throw new AiError("empty answer");
  // A real AI noticed danger that the word list above missed.
  const danger = markedDanger(text) ?? markedDanger(written);
  if (danger) return { role: "system", content: crisisReply(danger, languageOf(content, ctx.locale), place) };
  return { role: "assistant", content: text.slice(0, MAX_REPLY_LENGTH) };
}
