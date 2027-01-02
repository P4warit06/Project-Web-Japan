"use server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireMember } from "@/features/auth/dal";
import { withBinned } from "@/features/bin/urls";
import { parseForm, rawFormValues } from "@/features/common/form";
import type { FormState } from "@/features/common/types";
import { deleteMarkedFilesLater } from "@/features/media/service";
import { db } from "@/lib/db";
import { changeSideFor, createMemoryFor, deleteMemoryFor, updateMemoryFor } from "./core";
import { createMemorySchema, deleteSchema, heartSchema, sideSchema, updateMemorySchema } from "./schema";

/** Fields: tripId (hidden), title (required), content (required), happenedAt ("YYYY-MM-DDTHH:mm"),
 *  mood (one of MOODS or empty), tags (comma separated text). Redirects to /trips/[tripId]. */
export async function createMemoryAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { id: userId, coupleSpaceId } = await requireMember();
  const parsed = parseForm(createMemorySchema, formData);
  if (!parsed.ok) return parsed.state;
  const { tripId, newId, ...input } = parsed.data;
  const id = await createMemoryFor(db, { coupleSpaceId, userId }, tripId, input, newId);
  if (!id) return { ok: false, formError: "errors.notFound", values: rawFormValues(formData) };
  redirect(`/trips/${tripId}`);
}

/** Same fields + hidden `id`. */
export async function updateMemoryAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(updateMemorySchema, formData);
  if (!parsed.ok) return parsed.state;
  const { id, was, ...input } = parsed.data;
  const tripId = await updateMemoryFor(db, coupleSpaceId, id, input, was);
  if (!tripId) return { ok: false, formError: "errors.notFound", values: rawFormValues(formData) };
  redirect(`/trips/${tripId}`);
}

/** One's own side of a memory somebody else wrote. Fields: id (hidden), content (empty takes the words away). */
export async function saveSideAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { id: userId, coupleSpaceId } = await requireMember();
  const parsed = parseForm(sideSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { id, content } = parsed.data;
  if (!(await changeSideFor(db, { coupleSpaceId, userId }, id, { content }))) return { ok: false, formError: "errors.notFound" };
  refresh();
  return { ok: true };
}

/** Fields: id, on ("true" or "false"). */
export async function setHeartAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { id: userId, coupleSpaceId } = await requireMember();
  const parsed = parseForm(heartSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { id, on: heart } = parsed.data;
  if (!(await changeSideFor(db, { coupleSpaceId, userId }, id, { heart }))) return { ok: false, formError: "errors.notFound" };
  refresh();
  return { ok: true };
}

/** Hidden field `id`. Puts the memory into the bin. Redirects back to the trip, which offers the way back. */
export async function deleteMemoryAction(formData: FormData): Promise<void> {
  const { id: userId, coupleSpaceId } = await requireMember();
  const parsed = parseForm(deleteSchema, formData);
  const deleted = parsed.ok ? await deleteMemoryFor(db, { coupleSpaceId, userId }, parsed.data.id) : null;
  if (!deleted) redirect("/trips");
  deleteMarkedFilesLater(); // what was in the bin for too long went at the same time
  redirect(withBinned(`/trips/${deleted.tripId}`, deleted.entryId));
}
