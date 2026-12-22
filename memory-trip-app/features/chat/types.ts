import type { ChatRole } from "@/lib/ai/provider";

export const MAX_MESSAGE_LENGTH = 2000;

export type ChatMessageDTO = {
  id: string;
  /** "system" = the fixed safety message with helplines, never the bot's own words. */
  role: ChatRole;
  content: string;
  createdAt: string; // ISO datetime
};

/** Answer of POST /api/chat/messages. `error` is an i18n key. */
export type SendMessageResponse =
  | { ok: true; messages: ChatMessageDTO[] } // the saved user message, then the reply
  | { ok: false; error: string; status: number };
