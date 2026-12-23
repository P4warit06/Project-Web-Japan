// Reads the answer of POST /api/chat/messages in the browser while it is still arriving.
import type { ChatLine } from "./types";

/** Hands over each line as soon as it is complete. A response with only one line and no line break
 *  at its end (every error, and the demo) is read the same way. */
export async function readLines(body: ReadableStream<Uint8Array>, onLine: (line: ChatLine) => void): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder(); // keeps a letter that was cut in half until the rest arrives
  let text = "";
  for (let done = false; !done; ) {
    const chunk = await reader.read();
    done = chunk.done;
    const lines = (text + decoder.decode(chunk.value, { stream: !done })).split("\n");
    text = done ? "" : (lines.pop() ?? "");
    for (const line of lines) if (line) onLine(JSON.parse(line) as ChatLine);
  }
}
