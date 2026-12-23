import "server-only";
import { requireMember } from "@/features/auth/dal";
import { usesRealAi } from "@/lib/ai/config";
import { db } from "@/lib/db";
import { chatbotMemoriesFor, memoryPermissionFor } from "./core";
import type { ChatbotMemories, MemoryPermission } from "./types";

// Both are null while the bot is the simple program: it reads no memories, and a switch that does
// nothing would be a lie.

export async function getChatbotMemories(): Promise<ChatbotMemories | null> {
  if (!usesRealAi()) return null;
  const { coupleSpaceId, id: userId } = await requireMember();
  return chatbotMemoriesFor(db, { coupleSpaceId, userId });
}

export async function getMemoryPermission(memoryId: string): Promise<MemoryPermission | null> {
  if (!usesRealAi()) return null;
  const { coupleSpaceId, id: userId } = await requireMember();
  return memoryPermissionFor(db, { coupleSpaceId, userId }, memoryId);
}
