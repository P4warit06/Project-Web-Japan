"use server";
import { refresh } from "next/cache";
import { requireMember } from "@/features/auth/dal";
import { parseForm } from "@/features/common/form";
import type { FormState } from "@/features/common/types";
import { db } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import {
  addPackingItemsFor,
  addStarterListFor,
  deletePackingItemFor,
  setPackedFor,
  updatePackingItemFor,
  type PackingProblem,
} from "./core";
import { addSchema, deleteSchema, packedSchema, starterSchema, updateSchema } from "./schema";
import { STARTER_KEYS } from "./types";

const PROBLEMS = { notFound: "errors.notFound", noPerson: "errors.personGone", full: "errors.packingFull" };

/** The page then shows what is in the database now, also what the other person has changed meanwhile. */
function saved(): FormState {
  refresh();
  return { ok: true };
}

function problem(what: PackingProblem): FormState {
  // A line that is gone stays on the page a little longer: the message stands there.
  if (what !== "notFound") refresh();
  return { ok: false, formError: PROBLEMS[what] };
}

/** Fields: tripId, names (several with commas between them), carrierId (empty: both). */
export async function addPackingItemsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(addSchema, formData);
  if (!parsed.ok) return parsed.state;
  const result = await addPackingItemsFor(db, coupleSpaceId, parsed.data);
  return result === "added" ? saved() : problem(result);
}

/** Field: tripId. The names are written in the language of whoever taps. */
export async function addStarterListAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(starterSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { t } = await getT();
  const names = STARTER_KEYS.map((key) => t(`packing.starter.${key}`));
  const result = await addStarterListFor(db, coupleSpaceId, parsed.data.tripId, names);
  return result === "notFound" ? problem(result) : saved();
}

/** Fields: id, packed ("true" or "false"). */
export async function setPackedAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(packedSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { id, packed } = parsed.data;
  return (await setPackedFor(db, coupleSpaceId, id, packed)) ? saved() : problem("notFound");
}

/** Fields: id, name, carrierId (empty: both). */
export async function updatePackingItemAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(updateSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { id, ...input } = parsed.data;
  const result = await updatePackingItemFor(db, coupleSpaceId, id, input);
  return result === "saved" ? saved() : problem(result);
}

/** Field: id. */
export async function deletePackingItemAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(deleteSchema, formData);
  if (!parsed.ok) return parsed.state;
  await deletePackingItemFor(db, coupleSpaceId, parsed.data.id);
  return saved(); // also when the other person was faster: it is gone
}
