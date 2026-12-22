// One message in, one answer out. The chat page (http.ts) and the LINE bot both go through here, so
// the order is the same everywhere: safety first, then the rate limit, then the bot.
// Message text is private: it is never written to the log, not even when something fails.
import type { CurrentUser } from "@/features/auth/members";
import type { ChatProvider } from "@/lib/ai/provider";
import type { Db } from "@/lib/db-client";
import type { Locale } from "@/lib/i18n/config";
import type { RateLimiter } from "@/lib/security/rate-limit";
import { recentTurnsFor, saveExchangeFor } from "./core";
import { HISTORY_TURNS, botReply, safetyReply, type Reply } from "./respond";
import type { ChatMessageDTO } from "./types";

export type AnswerDeps = {
  db: Db;
  limiter: RateLimiter;
  /** Called only for ordinary messages, so a broken AI setup can never block the safety message. */
  getProvider: () => ChatProvider;
};

export type AnswerOptions = {
  /** Used when the message itself does not show a language. */
  locale: Locale;
  /** Set only for messages from LINE: its id of the message, stored so that "unsend" can find it. */
  lineMessageId?: string;
};

export type Answer =
  /** The person's message, then the answer. `saved` is false only for a safety message that could
   *  not be stored: show it all the same. */
  | { ok: true; messages: [ChatMessageDTO, ChatMessageDTO]; saved: boolean }
  | { ok: false; reason: "tooFast" | "failed" };

const logFailure = (what: string, err: unknown) =>
  console.error(`chat: ${what} failed:`, err instanceof Error ? err.name : "unknown error");

function unsaved(content: string, reply: Reply): [ChatMessageDTO, ChatMessageDTO] {
  const createdAt = new Date().toISOString();
  return [
    { id: crypto.randomUUID(), role: "user", content, createdAt },
    { id: crypto.randomUUID(), role: reply.role, content: reply.content, createdAt },
  ];
}

export async function answerMessage(
  { db, limiter, getProvider }: AnswerDeps,
  person: CurrentUser,
  content: string,
  { locale, lineMessageId }: AnswerOptions,
): Promise<Answer> {
  const owner = { coupleSpaceId: person.coupleSpaceId, userId: person.id };

  // SAFETY FIRST: nothing below may stand between a cry for help and this answer, not the rate
  // limit, not the database, not the bot.
  const safety = safetyReply(content, locale, lineMessageId ? "line" : "app");
  if (safety) {
    try {
      if (await limiter.allow(person.id)) {
        return { ok: true, saved: true, messages: await saveExchangeFor(db, owner, content, safety, lineMessageId) };
      }
    } catch (err) {
      logFailure("saving a safety message", err);
    }
    return { ok: true, saved: false, messages: unsaved(content, safety) };
  }

  try {
    if (!(await limiter.allow(person.id))) return { ok: false, reason: "tooFast" };
    const history = await recentTurnsFor(db, owner, HISTORY_TURNS);
    const reply = await botReply(getProvider(), history, content, { locale, displayName: person.displayName });
    return { ok: true, saved: true, messages: await saveExchangeFor(db, owner, content, reply, lineMessageId) };
  } catch (err) {
    logFailure("answering", err);
    return { ok: false, reason: "failed" };
  }
}
