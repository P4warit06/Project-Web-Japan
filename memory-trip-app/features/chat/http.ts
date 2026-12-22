// POST /api/chat/messages as a plain function with injected dependencies (see media/http.ts).
// Message text is private: it is never written to the log, not even when something fails.
import type { CurrentUser } from "@/features/auth/dal";
import type { ChatProvider } from "@/lib/ai/provider";
import type { Db } from "@/lib/db-client";
import type { Locale } from "@/lib/i18n/config";
import { isSameOrigin } from "@/lib/security/origin";
import type { RateLimiter } from "@/lib/security/rate-limit";
import { recentTurnsFor, saveExchangeFor } from "./core";
import { HISTORY_TURNS, botReply, safetyReply, type Reply } from "./respond";
import { sendMessageSchema } from "./schema";
import type { SendMessageResponse } from "./types";

export type ChatHttpDeps = {
  getUser: () => Promise<CurrentUser | null>;
  getLocale: () => Promise<Locale>;
  /** Called only for ordinary messages, so a broken AI setup can never block the safety message. */
  getProvider: () => ChatProvider;
  db: Db;
  limiter: RateLimiter;
};

// 2,000 characters are at most 12 KB of JSON ("\uXXXX" per character), plus the wrapper.
const MAX_BODY_BYTES = 16 * 1024;

const json = (body: SendMessageResponse, status: number) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const fail = (error: string, status: number) => json({ ok: false, error, status }, status);

const logFailure = (what: string, err: unknown) =>
  console.error(`chat: ${what} failed:`, err instanceof Error ? err.name : "unknown error");

/** Shown but not stored: used when saving is impossible, so help still reaches the person. */
function unsaved(content: string, reply: Reply): SendMessageResponse {
  const createdAt = new Date().toISOString();
  const message = (role: "user" | Reply["role"], text: string) => ({ id: crypto.randomUUID(), role, content: text, createdAt });
  return { ok: true, messages: [message("user", content), message(reply.role, reply.content)] };
}

export async function handleSendMessage(request: Request, deps: ChatHttpDeps): Promise<Response> {
  if (!isSameOrigin(request)) return fail("errors.invalid", 403);

  const user = await deps.getUser();
  if (!user) return fail("errors.signedOut", 401);

  // Refuse other formats and oversized bodies before reading them.
  if (!/^application\/json\b/i.test(request.headers.get("content-type") ?? "")) return fail("errors.invalid", 415);
  const declared = Number(request.headers.get("content-length"));
  if (!Number.isFinite(declared) || declared <= 0) return fail("errors.invalid", 411);
  if (declared > MAX_BODY_BYTES) return fail("errors.tooLong", 413);

  const parsed = sendMessageSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const tooLong = parsed.error.issues.some((i) => i.code === "too_big");
    return fail(tooLong ? "errors.tooLong" : "errors.required", 400);
  }
  const { content } = parsed.data;
  const locale = await deps.getLocale();
  const owner = { coupleSpaceId: user.coupleSpaceId, userId: user.id };
  const allowed = deps.limiter.allow(user.id);

  // SAFETY FIRST: before the rate limit can refuse and before any bot can answer.
  const safety = safetyReply(content, locale);
  if (safety) {
    if (!allowed) return json(unsaved(content, safety), 200);
    try {
      return json({ ok: true, messages: await saveExchangeFor(deps.db, owner, content, safety) }, 201);
    } catch (err) {
      logFailure("saving a safety message", err);
      return json(unsaved(content, safety), 200);
    }
  }

  if (!allowed) return fail("errors.chatTooFast", 429);

  try {
    const history = await recentTurnsFor(deps.db, owner, HISTORY_TURNS);
    const reply = await botReply(deps.getProvider(), history, content, { locale, displayName: user.displayName });
    return json({ ok: true, messages: await saveExchangeFor(deps.db, owner, content, reply) }, 201);
  } catch (err) {
    logFailure("answering", err);
    return fail("errors.chatFailed", 500);
  }
}
