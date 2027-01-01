"use server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireMember } from "@/features/auth/dal";
import { parseForm, rawFormValues } from "@/features/common/form";
import type { FormState } from "@/features/common/types";
import { db } from "@/lib/db";
import { createWishFor, deleteWishFor, setWishHeartFor, takeWishFor, updateWishFor } from "./core";
import { createWishSchema, deleteSchema, takeWishSchema, updateWishSchema, wishHeartSchema } from "./schema";

const LIST = "/places/wishes";

/** Fields: name (required), address, note, latitude, longitude. Redirects to the list. */
export async function createWishAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { id: userId, coupleSpaceId } = await requireMember();
  const parsed = parseForm(createWishSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { newId, ...input } = parsed.data;
  const problem = await createWishFor(db, { coupleSpaceId, userId }, input, newId);
  if (problem) return { ok: false, formError: problem, values: rawFormValues(formData) };
  redirect(LIST);
}

/** Same fields + hidden `id`. */
export async function updateWishAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(updateWishSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { id, was, ...input } = parsed.data;
  const problem = await updateWishFor(db, coupleSpaceId, id, input, was);
  if (problem) return { ok: false, formError: problem, values: rawFormValues(formData) };
  redirect(LIST);
}

/** One's own heart. Fields: id, on ("true" or "false"). */
export async function setWishHeartAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { id: userId, coupleSpaceId } = await requireMember();
  const parsed = parseForm(wishHeartSchema, formData);
  if (!parsed.ok) return parsed.state;
  const problem = await setWishHeartFor(db, { coupleSpaceId, userId }, parsed.data.id, parsed.data.on);
  if (problem) return { ok: false, formError: problem };
  refresh();
  return { ok: true };
}

/** The wish becomes a place of the trip. Fields: id, tripId. */
export async function takeWishAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(takeWishSchema, formData);
  if (!parsed.ok) return parsed.state;
  const problem = await takeWishFor(db, coupleSpaceId, parsed.data.id, parsed.data.tripId);
  if (problem) return { ok: false, formError: problem, values: rawFormValues(formData) };
  refresh();
  return { ok: true };
}

/** Hidden field `id`. Redirects back to the list. */
export async function deleteWishAction(formData: FormData): Promise<void> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(deleteSchema, formData);
  if (parsed.ok) await deleteWishFor(db, coupleSpaceId, parsed.data.id);
  redirect(LIST);
}
