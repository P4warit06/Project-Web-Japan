"use server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireMember } from "@/features/auth/dal";
import { withBinned } from "@/features/bin/urls";
import { idField, parseForm } from "@/features/common/form";
import type { FormState } from "@/features/common/types";
import { db } from "@/lib/db";
import { safeReturnTo } from "@/lib/security/origin";
import { deleteMediaFor, setPhotoDayFor, setPhotoHeartsFor, setTripCoverFor } from "./core";
import { deletePhotosSchema, intoMemorySchema, memoryWithSchema, parsePhotos, photoDaySchema, photoHeartsSchema } from "./schema";
import { deleteMarkedFilesLater } from "./service";
import { deletePhotosFor, putIntoMemoryFor, writeMemoryWithFor, type TidyProblem } from "./tidy";
import type { TidyFormState } from "./types";

const returnTo = z.string().optional();
const deleteSchema = z.object({ id: idField, returnTo });
const coverSchema = z.object({
  tripId: idField,
  mediaId: z.string().optional(),
  returnTo,
});

/** Fields: id (hidden), returnTo (optional internal path such as "/gallery" or "/trips/abc").
 *  Puts the photo into the bin. Redirects to returnTo (default "/gallery"), which offers the way back. */
export async function deleteMediaAction(formData: FormData): Promise<void> {
  const { id: userId, coupleSpaceId } = await requireMember();
  const parsed = parseForm(deleteSchema, formData);
  if (!parsed.ok) redirect("/gallery");
  const entryId = await deleteMediaFor(db, { coupleSpaceId, userId }, parsed.data.id);
  deleteMarkedFilesLater();
  redirect(withBinned(safeReturnTo(parsed.data.returnTo, "/gallery"), entryId));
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
  const parsed = parsePhotos(photoDaySchema, formData);
  if (!parsed.ok) return parsed.state;
  const found = await setPhotoDayFor(db, coupleSpaceId, parsed.data.photo, parsed.data.day);
  if (!found) return { ok: false, formError: "errors.notFound" };
  refresh();
  return { ok: true };
}

/** One's own hearts. Fields: photo (its id, once for each photo), on ("true" or "false"). Stays on the page. */
export async function setPhotoHeartsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { id: userId, coupleSpaceId } = await requireMember();
  const parsed = parsePhotos(photoHeartsSchema, formData);
  if (!parsed.ok) return parsed.state;
  const found = await setPhotoHeartsFor(db, { coupleSpaceId, userId }, parsed.data.photo, parsed.data.on);
  if (!found) return { ok: false, formError: "errors.notFound" };
  refresh();
  return { ok: true };
}

// ---- tidying: many photos of one trip. All of these stay on the page. ----
// Fields of each: tripId, photo (its id, once for each photo), was (JSON: in which memory they were, see tidy.ts).

const PROBLEMS: Record<TidyProblem, string> = { notFound: "errors.photosGone", moved: "errors.photosMoved" };

/** Also after a "no" the page gets the photos as they are now: that is what the person should look at. */
function answer(problem: TidyProblem | null, done: TidyFormState = { ok: true }): TidyFormState {
  refresh();
  return problem ? { ok: false, formError: PROBLEMS[problem] } : done;
}

/** And: into (the id of a memory of this trip, or NO_MEMORY). */
export async function putIntoMemoryAction(_prev: TidyFormState, formData: FormData): Promise<TidyFormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parsePhotos(intoMemorySchema, formData);
  if (!parsed.ok) return parsed.state;
  const { tripId, photo: ids, was, into } = parsed.data;
  return answer(await putIntoMemoryFor(db, coupleSpaceId, { tripId, ids, was }, into));
}

/** And: the fields of a new memory, as in `createMemoryAction`. */
export async function writeMemoryWithAction(_prev: TidyFormState, formData: FormData): Promise<TidyFormState> {
  const { id: userId, coupleSpaceId } = await requireMember();
  const parsed = parsePhotos(memoryWithSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { tripId, photo: ids, was, newId, ...input } = parsed.data;
  const result = await writeMemoryWithFor(db, { coupleSpaceId, userId }, { tripId, ids, was }, input, newId);
  return typeof result === "string" ? answer(result) : answer(null, { ok: true, ...result });
}

export async function deletePhotosAction(_prev: TidyFormState, formData: FormData): Promise<TidyFormState> {
  const { id: userId, coupleSpaceId } = await requireMember();
  const parsed = parsePhotos(deletePhotosSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { tripId, photo: ids, was } = parsed.data;
  const result = await deletePhotosFor(db, { coupleSpaceId, userId }, { tripId, ids, was });
  deleteMarkedFilesLater();
  return typeof result === "string" ? answer(result) : answer(null, { ok: true, ...result });
}
