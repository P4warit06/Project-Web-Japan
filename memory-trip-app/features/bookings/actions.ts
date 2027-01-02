"use server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireMember } from "@/features/auth/dal";
import { withBinned } from "@/features/bin/urls";
import { parseForm, rawFormValues } from "@/features/common/form";
import type { FormState } from "@/features/common/types";
import { deleteMarkedFilesLater } from "@/features/media/service";
import { db } from "@/lib/db";
import { createBookingFor, deleteBookingFor, deleteTicketFor, updateBookingFor } from "./core";
import { createBookingSchema, idSchema, updateBookingSchema } from "./schema";
import { bookingHref, bookingsHref } from "./urls";

/** Fields: tripId (hidden), kind, title and day (required), startsAt, endDay, endsAt, number, address, note. Leads to the
 *  new booking on the page with all of them: there its tickets can be added. */
export async function createBookingAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(createBookingSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { tripId, newId, ...input } = parsed.data;
  const result = await createBookingFor(db, coupleSpaceId, tripId, input, newId);
  if (typeof result === "string") return { ok: false, formError: result, values: rawFormValues(formData) };
  redirect(bookingHref(tripId, result.id));
}

/** Same fields, with `id` instead of `tripId`. */
export async function updateBookingAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(updateBookingSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { id, was, ...input } = parsed.data;
  const result = await updateBookingFor(db, coupleSpaceId, id, input, was);
  if (typeof result === "string") return { ok: false, formError: result, values: rawFormValues(formData) };
  redirect(bookingHref(result.tripId, id));
}

/** Hidden field `id`. Leads back to the other bookings of the trip, which offer the way back. */
export async function deleteBookingAction(formData: FormData): Promise<void> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(idSchema, formData);
  const deleted = parsed.ok ? await deleteBookingFor(db, coupleSpaceId, parsed.data.id) : null;
  redirect(deleted ? withBinned(bookingsHref(deleted.tripId), deleted.entryId) : "/trips");
}

/** Hidden field `id`, of a picture. Stays on the page. One that is already gone is as good as deleted. */
export async function deleteTicketAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(idSchema, formData);
  if (!parsed.ok) return parsed.state;
  await deleteTicketFor(db, coupleSpaceId, parsed.data.id);
  deleteMarkedFilesLater();
  refresh();
  return { ok: true };
}
