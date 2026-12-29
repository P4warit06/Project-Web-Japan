"use server";
import { refresh } from "next/cache";
import { requireMember } from "@/features/auth/dal";
import { parseForm, rawFormValues } from "@/features/common/form";
import { db } from "@/lib/db";
import { createPlanItemFor, deletePlanItemFor, updatePlanItemFor } from "./core";
import { createPlanItemSchema, deleteSchema, updatePlanItemSchema } from "./schema";
import type { PlanFormState } from "./types";

// These do not redirect: people plan ten things in a row, so the page stays where it is and shows the new state.

/** Fields: tripId (hidden), title (required), day ("YYYY-MM-DD" or empty), startsAt ("HH:mm"), placeId, note. */
export async function createPlanItemAction(_prev: PlanFormState, formData: FormData): Promise<PlanFormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(createPlanItemSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { tripId, newId, ...input } = parsed.data;
  const problem = await createPlanItemFor(db, coupleSpaceId, tripId, input, newId);
  if (problem) return { ok: false, formError: problem, values: rawFormValues(formData) };
  refresh();
  // The day goes back into the form, which is ready for the next line of the same day.
  return { ok: true, saved: { title: input.title, day: input.day }, values: { day: input.day ?? "" } };
}

/** Same fields, with `id` instead of `tripId`. */
export async function updatePlanItemAction(_prev: PlanFormState, formData: FormData): Promise<PlanFormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(updatePlanItemSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { id, was, ...input } = parsed.data;
  const problem = await updatePlanItemFor(db, coupleSpaceId, id, input, was);
  if (problem) return { ok: false, formError: problem, values: rawFormValues(formData) };
  refresh();
  return { ok: true, saved: { title: input.title, day: input.day } };
}

/** Hidden field `id`. A line that is already gone is as good as deleted. */
export async function deletePlanItemAction(_prev: PlanFormState, formData: FormData): Promise<PlanFormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(deleteSchema, formData);
  if (!parsed.ok) return parsed.state;
  await deletePlanItemFor(db, coupleSpaceId, parsed.data.id);
  refresh();
  return { ok: true };
}
