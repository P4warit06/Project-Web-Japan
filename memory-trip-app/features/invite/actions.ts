"use server";
import { refresh } from "next/cache";
import { z } from "zod";
import { idField, parseForm } from "@/features/common/form";
import { currentActor } from "@/features/privacy/service";
import { db } from "@/lib/db";
import { cancelInviteFor, confirmPartner, declineJoin, invitePartner } from "./core";
import type { NewInvite } from "./types";

const answerSchema = z.object({ request: idField });

/** Makes a code for the partner; an older one stops working. The answer is the only time the code can be
 *  read. Null when the book is full: the refreshed page then shows both names. */
export async function createInviteAction(): Promise<NewInvite | null> {
  const invite = await invitePartner(db, await currentActor());
  refresh();
  return invite;
}

/** No fields. Takes the code back. */
export async function cancelInviteAction(): Promise<void> {
  const { coupleSpaceId } = await currentActor();
  await cancelInviteFor(db, coupleSpaceId);
  refresh();
}

/** Field: `request`, the one the page had shown. Lets that person in. False if the request is gone. */
export async function confirmPartnerAction(formData: FormData): Promise<boolean> {
  const actor = await currentActor();
  const parsed = parseForm(answerSchema, formData);
  const isIn = parsed.ok && (await confirmPartner(db, actor, parsed.data.request));
  refresh();
  return isIn;
}

/** Field: `request`. Says "no" to that person. False if the request is gone: perhaps somebody has said
 *  "yes" on another device, so the page must not claim that nobody was let in. */
export async function declineJoinAction(formData: FormData): Promise<boolean> {
  const { coupleSpaceId } = await currentActor();
  const parsed = parseForm(answerSchema, formData);
  const isDeleted = parsed.ok && (await declineJoin(db, coupleSpaceId, parsed.data.request));
  refresh();
  return isDeleted;
}
