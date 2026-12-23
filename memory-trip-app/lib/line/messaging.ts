// The one thing we ask of LINE's Messaging API: answer someone who wrote first. There is no function
// to send ("push") a message to somebody who did not: that costs money and nobody asked for it.
// https://developers.line.biz/en/reference/messaging-api/#send-reply-message
const REPLY_URL = "https://api.line.me/v2/bot/message/reply";
const MAX_TEXT_LENGTH = 5000; // LINE refuses a longer text
const TIME_LIMIT_MS = 5000;

/** The status code of the answer, or the kind of error when none came. */
async function post(accessToken: string, body: string): Promise<number | string> {
  try {
    const { status } = await fetch(REPLY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
      body,
      signal: AbortSignal.timeout(TIME_LIMIT_MS),
    });
    return status;
  } catch (err) {
    return err instanceof Error ? err.name : "unknown error";
  }
}

/** Returns whether LINE has taken the text. Never throws. A reply that fails is logged by its status
 *  alone: no text, no token. */
export async function replyText(accessToken: string, replyToken: string, text: string): Promise<boolean> {
  // Cutting a long text can split an emoji in two; toWellFormed() replaces the broken half.
  const message = { type: "text", text: text.slice(0, MAX_TEXT_LENGTH).toWellFormed() };
  const body = JSON.stringify({ replyToken, messages: [message] });

  let result = await post(accessToken, body);
  // Once more if LINE was not reached or had a problem of its own. This cannot answer twice, even if
  // the first call did arrive: a reply token works only once.
  if (typeof result === "string" || result >= 500) result = await post(accessToken, body);
  if (result !== 200) console.error("line reply: failed:", result);
  return result === 200;
}
