import type { ChatRole } from "@/lib/ai/provider";

export const MAX_MESSAGE_LENGTH = 2000;

export type ChatMessageDTO = {
  id: string;
  /** "system" = the fixed safety message with helplines, never the bot's own words. */
  role: ChatRole;
  content: string;
  createdAt: string; // ISO datetime
};

/** How a message to POST /api/chat/messages ended. `error` is an i18n key. */
export type SendMessageResponse =
  | { ok: true; messages: ChatMessageDTO[] } // the saved user message, then the reply
  | { ok: false; error: string; status: number };

/** The response is one of these per line (NDJSON): the new pieces of the answer while it is being
 *  written, if the bot can do that, and always the end, which replaces what the pieces showed. */
export type ChatLine = { text: string } | SendMessageResponse;
