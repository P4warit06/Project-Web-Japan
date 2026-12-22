import "server-only";
import { requireMember } from "@/features/auth/dal";
import type { Page } from "@/features/common/types";
import { db } from "@/lib/db";
import { listMessagesFor } from "./core";
import type { ChatMessageDTO } from "./types";

/** The signed-in person's own chat, never the partner's. */
export async function listChatMessages(opts: { cursor?: string } = {}): Promise<Page<ChatMessageDTO>> {
  const user = await requireMember();
  return listMessagesFor(db, { coupleSpaceId: user.coupleSpaceId, userId: user.id }, opts.cursor);
}
