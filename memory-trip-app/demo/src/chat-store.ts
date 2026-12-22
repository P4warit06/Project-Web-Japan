// The demo's chat history: its own small list in this browser's localStorage, apart from the
// trips, so it can be cleared alone. Same rules as store.ts: nothing is sent anywhere, and
// saved data is only used if it looks right.
import { CHAT_ROLES } from "@/lib/ai/provider";
import type { ChatMessageDTO } from "@/features/chat/types";

const KEY = "memory-trip-demo:chat:v1";
const MAX_KEPT = 200;

/** Saved messages that look right; anything else (hand-edited, corrupted) gives an empty chat. */
export function parseChat(raw: string | null): ChatMessageDTO[] {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    const ok = (m: Partial<ChatMessageDTO> | null) =>
      typeof m?.id === "string" &&
      typeof m.content === "string" &&
      typeof m.createdAt === "string" &&
      CHAT_ROLES.some((role) => role === m.role);
    return Array.isArray(list) && list.every(ok) ? (list as ChatMessageDTO[]) : [];
  } catch {
    return [];
  }
}

let messages: ChatMessageDTO[] | undefined;

export const chatStore = {
  get(): ChatMessageDTO[] {
    if (!messages) {
      let raw: string | null = null;
      try {
        raw = window.localStorage.getItem(KEY);
      } catch {
        // private mode or blocked storage: the chat lives in memory only
      }
      messages = parseChat(raw);
    }
    return messages;
  },
  set(next: ChatMessageDTO[]) {
    messages = next.slice(-MAX_KEPT);
    try {
      window.localStorage.setItem(KEY, JSON.stringify(messages));
    } catch {
      // storage full or blocked: keep it in memory
    }
  },
};
