"use server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireMember } from "@/features/auth/dal";
import { idField, parseForm } from "@/features/common/form";
import type { FormState } from "@/features/common/types";
import { db } from "@/lib/db";
import { safeReturnTo } from "@/lib/security/origin";
import { deleteMediaFor, setPhotoDayFor, setTripCoverFor } from "./core";
import { parsePhotoDay } from "./schema";
import { deleteMarkedFilesLater } from "./service";

const returnTo = z.string().optional();
const deleteSchema = z.object({ id: idField, returnTo });
const coverSchema = z.object({
  tripId: idField,
  mediaId: z.string().optional(),
  returnTo,
});

/** Fields: id (hidden), returnTo (optional internal path such as "/gallery" or "/trips/abc").
 *  Deletes the photo and its files. Redirects to returnTo (default "/gallery"). */
export async function deleteMediaAction(formData: FormData): Promise<void> {
  const { id: userId, coupleSpaceId } = await requireMember();
  const parsed = parseForm(deleteSchema, formData);
  if (parsed.ok) {
    await deleteMediaFor(db, { coupleSpaceId, userId }, parsed.data.id);
    deleteMarkedFilesLater();
  }
  redirect(safeReturnTo(parsed.ok ? parsed.data.returnTo : undefined, "/gallery"));
}

/** Fields: tripId, mediaId (empty string removes the cover), returnTo (optional internal path).
 *  The photo must belong to that trip. Redirects to returnTo (default "/trips/[tripId]"). */
export async function setTripCoverAction(formData: FormData): Promise<void> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(coverSchema, formData);
  if (!parsed.ok) redirect("/trips");
  const { tripId, mediaId, returnTo } = parsed.data;
  const mediaParsed = mediaId ? idField.safeParse(mediaId) : null;
  if (!mediaParsed || mediaParsed.success) {
    await setTripCoverFor(db, coupleSpaceId, tripId, mediaParsed ? mediaParsed.data : null);
  }
  redirect(safeReturnTo(returnTo, `/trips/${tripId}`));
}

/** Fields: photo (its id, once for each photo), day ("YYYY-MM-DD", empty: not known). Stays on the page. */
export async function setPhotoDayAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parsePhotoDay(formData);
  if (!parsed.ok) return parsed.state;
  const found = await setPhotoDayFor(db, coupleSpaceId, parsed.data.photos, parsed.data.day);
  if (!found) return { ok: false, formError: "errors.notFound" };
  refresh();
  return { ok: true };
}
