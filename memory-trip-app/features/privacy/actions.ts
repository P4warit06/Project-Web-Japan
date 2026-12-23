"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { deleteSession } from "@/features/auth/session";
import { parseForm } from "@/features/common/form";
import { deleteMarkedFilesLater } from "@/features/media/service";
import { db } from "@/lib/db";
import { agreeToBookDeletionFor, cancelBookDeletionFor, leaveBookFor, requestBookDeletionFor } from "./core";
import { currentActor } from "./service";
import { dataPage } from "./types";

const leaveSchema = z.object({
  alone: z.enum(["yes", "no"]),
  deleteMyPhotos: z.literal("on").optional(),
});

/** Fields: alone ("yes" or "no": what the page had said), deleteMyPhotos (a checkbox). Signs out and
 *  redirects to /login?out=left, or to /login?out=book if the whole book was deleted. */
export async function leaveBookAction(formData: FormData): Promise<void> {
  const actor = await currentActor();
  const parsed = parseForm(leaveSchema, formData);
  if (!parsed.ok) redirect(dataPage("changed"));
  const { alone, deleteMyPhotos } = parsed.data;
  const result = await leaveBookFor(db, actor, { alone: alone === "yes", deleteMyPhotos: deleteMyPhotos === "on" });
  if (result === "changed") redirect(dataPage("changed"));
  await signOutAfterDeletion(result === "left" ? "left" : "book");
}

// Every action ends with a redirect: to the page with a message about what has happened, or out.

/** No fields. Asks the partner to agree to deleting the whole book. */
export async function requestBookDeletionAction(): Promise<void> {
  redirect(dataPage(await requestBookDeletionFor(db, await currentActor())));
}

/** No fields. Takes the request back, or declines the partner's. */
export async function cancelBookDeletionAction(): Promise<void> {
  redirect(dataPage(await cancelBookDeletionFor(db, await currentActor())));
}

/** No fields. Deletes the whole book if the partner has asked for it, and signs out. */
export async function agreeToBookDeletionAction(): Promise<void> {
  const result = await agreeToBookDeletionFor(db, await currentActor());
  if (result === "changed") redirect(dataPage("changed"));
  await signOutAfterDeletion("book");
}

async function signOutAfterDeletion(what: "left" | "book"): Promise<never> {
  deleteMarkedFilesLater();
  await deleteSession();
  redirect(`/login?out=${what}`);
}
