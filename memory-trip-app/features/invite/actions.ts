"use server";
import { refresh } from "next/cache";
import { requireMember } from "@/features/auth/dal";
import { db } from "@/lib/db";
import { cancelInviteFor, invitePartner, type NewInvite } from "./core";

/** Makes a code for the partner; an older one stops working. The answer is the only time the code can be
 *  read. Null when the book is full: the refreshed page then shows both names. */
export async function createInviteAction(): Promise<NewInvite | null> {
  const invite = await invitePartner(db, await requireMember());
  refresh();
  return invite;
}

export async function cancelInviteAction(): Promise<void> {
  const { coupleSpaceId } = await requireMember();
  await cancelInviteFor(db, coupleSpaceId);
  refresh();
}
