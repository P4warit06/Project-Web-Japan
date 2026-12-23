// POST /api/line/webhook as a plain function with injected dependencies (see media/http.ts): checks
// that the call comes from LINE and answers at once. LINE waits two seconds, the bot may need more, so
// the work is done after the response.
// https://developers.line.biz/en/docs/messaging-api/check-webhook-error-statistics/
import { replyText } from "@/lib/line/messaging";
import { isSignedByLine } from "@/lib/line/signature";
import { handleEvents, type LineBotDeps } from "./handle";
import { parseWebhook } from "./schema";

const VARIABLES = ["LINE_CHANNEL_SECRET", "LINE_CHANNEL_ACCESS_TOKEN"];
const MAX_BODY_BYTES = 1024 * 1024;

export type WebhookDeps = Omit<LineBotDeps, "reply"> & {
  env: Record<string, string | undefined>;
  /** Runs the work once the response is out: `after` from Next.js. */
  later: (work: () => Promise<void>) => void;
};

const status = (code: number) => new Response(null, { status: code });

/** The bytes exactly as they arrived, or null as soon as there are too many. */
async function readBody(request: Request): Promise<Buffer | null> {
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export async function handleWebhook(request: Request, deps: WebhookDeps): Promise<Response> {
  const { LINE_CHANNEL_SECRET: channelSecret, LINE_CHANNEL_ACCESS_TOKEN: accessToken } = deps.env;
  if (!channelSecret || !accessToken) {
    console.error("line webhook: not set up, missing:", VARIABLES.filter((name) => !deps.env[name]).join(", "));
    return status(503);
  }

  const body = await readBody(request);
  if (!body) return status(413);
  // Nothing may look inside the body before this line.
  if (!isSignedByLine(body, request.headers.get("x-line-signature"), channelSecret)) return status(401);

  const events = parseWebhook(body.toString("utf8"));
  if (!events) return status(400);
  if (events.length > 0) {
    const reply = (replyToken: string, text: string) => replyText(accessToken, replyToken, text);
    deps.later(() => handleEvents(events, { ...deps, reply }));
  }
  return status(200);
}
