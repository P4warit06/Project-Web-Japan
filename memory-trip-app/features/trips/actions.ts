"use server";
import { redirect } from "next/navigation";
import { requireMember } from "@/features/auth/dal";
import { withBinned } from "@/features/bin/urls";
import { parseForm, rawFormValues } from "@/features/common/form";
import type { FormState } from "@/features/common/types";
import { deleteMarkedFilesLater } from "@/features/media/service";
import { db } from "@/lib/db";
import { createTripFor, deleteTripFor, updateTripFor } from "./core";
import { createTripSchema, deleteSchema, updateTripSchema } from "./schema";

/** Fields: title (required), description, startDate, endDate ("YYYY-MM-DD"). Redirects to /trips/[id]. */
export async function createTripAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(createTripSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { newId, ...input } = parsed.data;
  const id = await createTripFor(db, coupleSpaceId, input, newId);
  redirect(`/trips/${id}`);
}

/** Same fields + hidden `id`. Redirects to /trips/[id]. */
export async function updateTripAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(updateTripSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { id, was, ...input } = parsed.data;
  const found = await updateTripFor(db, coupleSpaceId, id, input, was);
  if (!found) return { ok: false, formError: "errors.notFound", values: rawFormValues(formData) };
  redirect(`/trips/${id}`);
}

/** Hidden field `id`. Puts the trip into the bin. Redirects to /trips, which offers the way back. */
export async function deleteTripAction(formData: FormData): Promise<void> {
  const { id: userId, coupleSpaceId } = await requireMember();
  const parsed = parseForm(deleteSchema, formData);
  if (!parsed.ok) redirect("/trips");
  const entryId = await deleteTripFor(db, { coupleSpaceId, userId }, parsed.data.id);
  deleteMarkedFilesLater();
  redirect(withBinned("/trips", entryId));
}
