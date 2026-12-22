// The seam between the chat and whatever writes the replies: fixed rules now (mock.ts), a real
// model in milestone M6. Safety is NOT a provider's job: lib/security/crisis.ts runs first.
import type { Locale } from "@/lib/i18n/config";

export const CHAT_ROLES = ["user", "assistant", "system"] as const;
/** "system" is the fixed safety message (lib/security/crisis.ts), stored with the conversation. */
export type ChatRole = (typeof CHAT_ROLES)[number];
export type ChatTurn = { role: ChatRole; content: string };

export type ChatContext = {
  /** The app's language, used when the message itself does not show one. */
  locale: Locale;
  /** The nickname of the person writing. */
  displayName: string;
};

export interface ChatProvider {
  /** `messages` is the recent conversation, oldest first; the last one is the new user message. */
  reply(messages: readonly ChatTurn[], ctx: ChatContext): Promise<string>;
}
