// One message in, one answer out. The chat page (http.ts) and the LINE bot both go through here, so
// the order is the same everywhere: safety first, then the limits, then the bot.
// Message text is private: it is never written to the log, not even when something fails.
import { memoryNotesFor } from "@/features/ai-memory/core";
import type { CurrentUser } from "@/features/auth/members";
import { AiError, type ChatProvider } from "@/lib/ai/provider";
import type { Db } from "@/lib/db-client";
import type { Locale } from "@/lib/i18n/config";
import type { RateLimiter } from "@/lib/security/rate-limit";
import { clearsFor, forgetAiNoticeFor, noteAiFor, recentTurnsFor, saveExchangeFor } from "./core";
import { HISTORY_TURNS, botReply, safetyReply, type Reply } from "./respond";
import type { ChatMessageDTO } from "./types";

export type AnswerDeps = {
  db: Db;
  limiter: RateLimiter;
  /** Counts only messages that go to an external provider, because those cost money. */
  dailyLimiter?: RateLimiter;
  /** Called only for ordinary messages, so a broken AI setup can never block the safety message. */
  getProvider: () => ChatProvider;
};

export type AnswerOptions = {
  /** Used when the message itself does not show a language. */
  locale: Locale;
  /** Set only for messages from LINE: its id of the message, stored so that "unsend" can find it. */
  lineMessageId?: string;
  /** Called with each new piece while the answer is being written. Only a preview: the answer that
   *  is returned replaces it, and can be a different one (a refusal, the safety message). */
  onText?: (piece: string) => void;
};

type Exchange = [ChatMessageDTO, ChatMessageDTO];

export type Answer =
  /** The person's message, then the answer. `saved` is false when the chat was cleared in the meantime,
   *  and for a safety message that could not be stored: show it all the same. */
  | { ok: true; messages: Exchange; saved: boolean }
  /** `daily` is set when "tooFast" means the limit per day, not the one per minute. */
  | { ok: false; reason: "tooFast" | "failed"; daily?: true };

/** Only the kind of error: the text of an unknown one could quote the message. */
function logFailure(what: string, err: unknown) {
  const kind = err instanceof AiError ? err.message : err instanceof Error ? err.name : "unknown error";
  console.error(`chat: ${what} failed:`, kind);
}

function unsaved(content: string, reply: Reply): Exchange {
  const createdAt = new Date().toISOString();
  return [
    { id: crypto.randomUUID(), role: "user", content, createdAt },
    { id: crypto.randomUUID(), role: reply.role, content: reply.content, createdAt },
  ];
}

/** A safety message is shown whether or not it could be stored. */
async function showSafety(content: string, reply: Reply, save: () => Promise<Exchange | null>): Promise<Answer> {
  try {
    const messages = await save();
    if (messages) return { ok: true, saved: true, messages };
  } catch (err) {
    logFailure("saving a safety message", err);
  }
  return { ok: true, saved: false, messages: unsaved(content, reply) };
}

export async function answerMessage(
  { db, limiter, dailyLimiter, getProvider }: AnswerDeps,
  person: CurrentUser,
  content: string,
  { locale, lineMessageId, onText }: AnswerOptions,
): Promise<Answer> {
  const owner = { coupleSpaceId: person.coupleSpaceId, userId: person.id };
  const place = lineMessageId ? "line" : "app";
  const save = (reply: Reply, clears?: number) => saveExchangeFor(db, owner, content, reply, { lineMessageId, clears });

  // SAFETY FIRST: nothing below may stand between a cry for help and this answer, not the rate
  // limit, not the database, not the bot.
  const safety = safetyReply(content, locale, place);
  if (safety) {
    return showSafety(content, safety, async () => ((await limiter.allow(person.id)) ? save(safety) : null));
  }

  try {
    const clears = await clearsFor(db, owner);
    if (!(await limiter.allow(person.id))) return { ok: false, reason: "tooFast" };
    const provider = getProvider();
    if (provider.external && dailyLimiter && !(await dailyLimiter.allow(person.id))) {
      return { ok: false, reason: "tooFast", daily: true };
    }
    // The chat page says all the time where messages go, so writing there counts as knowing it. In LINE
    // the bot has said it before it comes here (features/line-bot/handle.ts).
    const since = provider.external ? (await noteAiFor(db, person.id)).since : undefined;
    const [history, memories] = await Promise.all([
      recentTurnsFor(db, owner, HISTORY_TURNS, since),
      provider.external ? memoryNotesFor(db, owner) : undefined,
    ]);
    const ctx = { locale, displayName: person.displayName, memories, onText };
    const reply = await botReply(provider, history, content, ctx, place);
    if (reply.role === "system") return showSafety(content, reply, () => save(reply, clears));
    if (!provider.external) await forgetAiNoticeFor(db, person.id);
    const messages = await save(reply, clears);
    return messages ? { ok: true, saved: true, messages } : { ok: true, saved: false, messages: unsaved(content, reply) };
  } catch (err) {
    logFailure("answering", err);
    return { ok: false, reason: "failed" };
  }
}
