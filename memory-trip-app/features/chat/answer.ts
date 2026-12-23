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
  /** Messages go to an AI company: people have to know that, and it costs money. */
  realAi: boolean;
  /** Counts only messages to a real AI, because those cost money. */
  dailyLimiter?: RateLimiter;
  /** Called only for ordinary messages, so a broken AI setup can never block the safety message. */
  getProvider: () => ChatProvider;
};

export type AnswerOptions = {
  /** Used when the message itself does not show a language. */
  locale: Locale;
  /** The person knows that messages go to an AI company: the page they write on says so, or the bot in
   *  LINE has told them. If not, nothing is sent to a real AI. */
  knowsAboutAi: boolean;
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
  /** `daily` is set when "tooFast" means the limit per day, not the one per minute. "untold": tell them
   *  about the AI company first (`knowsAboutAi`). */
  | { ok: false; reason: "tooFast" | "failed" | "untold"; daily?: true };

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
  { db, limiter, dailyLimiter, getProvider, realAi }: AnswerDeps,
  person: CurrentUser,
  content: string,
  { locale, knowsAboutAi, lineMessageId, onText }: AnswerOptions,
): Promise<Answer> {
  const owner = { coupleSpaceId: person.coupleSpaceId, userId: person.id };
  const place = lineMessageId ? "line" : "app";
  const save = async (reply: Reply, clears: number) => {
    // The simple program promises to send nothing anywhere. So what is written to it, a cry for help
    // above all, must not go to a company later either, when a real AI is switched on (again).
    if (!realAi) await forgetAiNoticeFor(db, person.id);
    return saveExchangeFor(db, owner, content, reply, { lineMessageId, clears });
  };

  // SAFETY FIRST: nothing below may stand between a cry for help and this answer, not the rate
  // limit, not the database, not the bot.
  const safety = safetyReply(content, locale, place);
  if (safety) {
    return showSafety(content, safety, async () => {
      const clears = await clearsFor(db, owner);
      return (await limiter.allow(person.id)) ? save(safety, clears) : null;
    });
  }
  if (realAi && !knowsAboutAi) return { ok: false, reason: "untold" };

  try {
    const clears = await clearsFor(db, owner);
    if (!(await limiter.allow(person.id))) return { ok: false, reason: "tooFast" };
    const provider = getProvider();
    if (realAi && dailyLimiter && !(await dailyLimiter.allow(person.id))) {
      return { ok: false, reason: "tooFast", daily: true };
    }
    const since = realAi ? await noteAiFor(db, person.id) : undefined;
    const [history, memories] = await Promise.all([
      recentTurnsFor(db, owner, HISTORY_TURNS, since),
      realAi ? memoryNotesFor(db, owner) : undefined,
    ]);
    const ctx = { locale, displayName: person.displayName, memories, onText };
    const reply = await botReply(provider, history, content, ctx, place);
    if (reply.role === "system") return showSafety(content, reply, () => save(reply, clears));
    const messages = await save(reply, clears);
    return messages ? { ok: true, saved: true, messages } : { ok: true, saved: false, messages: unsaved(content, reply) };
  } catch (err) {
    logFailure("answering", err);
    return { ok: false, reason: "failed" };
  }
}
