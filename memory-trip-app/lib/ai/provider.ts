// The seam between the chat and whatever writes the replies: fixed rules (mock.ts) or a real AI
// (anthropic.ts). Safety is NOT a provider's job: lib/security/crisis.ts runs first.
import type { Locale } from "@/lib/i18n/config";

export const CHAT_ROLES = ["user", "assistant", "system"] as const;
/** "system" is the fixed safety message (lib/security/crisis.ts), stored with the conversation. */
export type ChatRole = (typeof CHAT_ROLES)[number];
export type ChatTurn = { role: ChatRole; content: string };

/** A memory the person lets the bot use (features/ai-memory/core.ts), shortened. */
export type MemoryNote = { title: string; date: string; trip: string; text: string };

export type ChatContext = {
  /** The app's language, used when the message itself does not show one. */
  locale: Locale;
  /** The nickname of the person writing. */
  displayName: string;
  /** What the person allows the bot to know. Only an external provider gets it. */
  memories?: readonly MemoryNote[];
  /** Called with each new piece while the answer is being written, by providers that can. */
  onText?: (piece: string) => void;
};

export interface ChatProvider {
  /** True when messages leave the app and every answer costs money. Then the daily limit counts, and
   *  the memories the person allowed are sent along. */
  readonly external?: boolean;
  /** `messages` is the recent conversation, oldest first; the last one is the new user message. */
  reply(messages: readonly ChatTurn[], ctx: ChatContext): Promise<string>;
}

/** An error whose message may go to the log: we wrote it ourselves, and it names a setting or a kind
 *  of problem, never what someone wrote. Of every other error only the name is logged. */
export class AiError extends Error {}
