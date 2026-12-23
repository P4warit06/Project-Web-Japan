// POST /api/chat/messages as a plain function with injected dependencies (see media/http.ts):
// checks the request, leaves the answer to answer.ts, and passes it on while it is being written.
import type { CurrentUser } from "@/features/auth/members";
import type { Locale } from "@/lib/i18n/config";
import { isSameOrigin } from "@/lib/security/origin";
import { answerMessage, type Answer, type AnswerDeps } from "./answer";
import { sendMessageSchema } from "./schema";
import type { ChatLine, SendMessageResponse } from "./types";

export type ChatHttpDeps = AnswerDeps & {
  getUser: () => Promise<CurrentUser | null>;
  getLocale: () => Promise<Locale>;
  /** Keeps the server at work until the promise is done, also when the person has left the page. */
  keepAlive: (work: Promise<void>) => void;
};

// 2,000 characters are at most 12 KB of JSON ("\uXXXX" per character), plus the wrapper.
const MAX_BODY_BYTES = 16 * 1024;

const headers = { "Cache-Control": "no-store" };
const fail = (error: string, status: number) =>
  Response.json({ ok: false, error, status } satisfies SendMessageResponse, { status, headers });

function toResponse(answer: Answer): SendMessageResponse {
  if (answer.ok) return { ok: true, messages: answer.messages };
  if (answer.reason === "untold") return { ok: false, error: "errors.aiFirst", status: 409 };
  if (answer.reason === "failed") return { ok: false, error: "errors.botFailed", status: 500 };
  return { ok: false, error: answer.daily ? "errors.chatDaily" : "errors.chatTooFast", status: 429 };
}

/** Sends the answer line by line (see ChatLine). The status is decided by whatever comes first, the
 *  first words or the end: an answer that fails before its first words is an ordinary error. */
async function streamAnswer(
  start: (onText: (piece: string) => void) => Promise<Answer>,
  keepAlive: ChatHttpDeps["keepAlive"],
): Promise<Response> {
  const encoder = new TextEncoder();
  const firstWords = Promise.withResolvers<null>();
  let page: ReadableStreamDefaultController<Uint8Array> | null = null;
  const send = (line: ChatLine) => page?.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      page = controller;
    },
    // The person closed the page. The answer is still finished and saved, it just has no reader.
    cancel() {
      page = null;
    },
  });

  const end = start((text) => {
    send({ text });
    firstWords.resolve(null);
  }).then(toResponse);
  keepAlive(
    end.then((response) => {
      send(response);
      page?.close();
    }),
  );

  const early = await Promise.race([firstWords.promise, end]);
  if (early && !early.ok) return fail(early.error, early.status);
  return new Response(body, { headers: { ...headers, "Content-Type": "application/x-ndjson; charset=utf-8" } });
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

  const locale = await deps.getLocale();
  const { content, realAi: knowsAboutAi } = parsed.data;
  return streamAnswer((onText) => answerMessage(deps, user, content, { locale, knowsAboutAi, onText }), deps.keepAlive);
}
