"use server";
import { refresh } from "next/cache";
import { requireMember } from "@/features/auth/dal";
import { db } from "@/lib/db";
import { clearHistoryFor } from "./core";

/** Deletes the signed-in person's whole chat for good. Takes nothing from the form: there is
 *  only one chat per person, so there is no id that could point at someone else's. */
export async function clearChatAction(): Promise<void> {
  const user = await requireMember();
  await clearHistoryFor(db, { coupleSpaceId: user.coupleSpaceId, userId: user.id });
  refresh();
}
