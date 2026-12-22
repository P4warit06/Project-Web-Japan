// POST /api/chat/messages as a plain function with injected dependencies (see media/http.ts):
// checks the request, then leaves the answer to answer.ts.
import type { CurrentUser } from "@/features/auth/members";
import type { Locale } from "@/lib/i18n/config";
import { isSameOrigin } from "@/lib/security/origin";
import { answerMessage, type AnswerDeps } from "./answer";
import { sendMessageSchema } from "./schema";
import type { SendMessageResponse } from "./types";

export type ChatHttpDeps = AnswerDeps & {
  getUser: () => Promise<CurrentUser | null>;
  getLocale: () => Promise<Locale>;
};

// 2,000 characters are at most 12 KB of JSON ("\uXXXX" per character), plus the wrapper.
const MAX_BODY_BYTES = 16 * 1024;

const json = (body: SendMessageResponse, status: number) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const fail = (error: string, status: number) => json({ ok: false, error, status }, status);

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

  const answer = await answerMessage(deps, user, parsed.data.content, { locale: await deps.getLocale() });
  if (answer.ok) return json({ ok: true, messages: answer.messages }, answer.saved ? 201 : 200);
  return answer.reason === "tooFast" ? fail("errors.chatTooFast", 429) : fail("errors.chatFailed", 500);
}
