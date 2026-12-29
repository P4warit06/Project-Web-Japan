"use server";
import { refresh } from "next/cache";
import { requireMember } from "@/features/auth/dal";
import { parseForm } from "@/features/common/form";
import type { FormState } from "@/features/common/types";
import { db } from "@/lib/db";
import { addBudgetItemFor, deleteBudgetItemFor, setRateFor, updateBudgetItemFor } from "./core";
import { addSchema, deleteSchema, rateSchema, updateSchema } from "./schema";

const NOT_FOUND: FormState = { ok: false, formError: "errors.notFound" };

/** The page then shows what is in the database now, also what the other person has changed meanwhile. */
function saved(): FormState {
  refresh();
  return { ok: true };
}

/** Fields: tripId, name, category, currency, planned, spent (as typed; at least one of the two). */
export async function addBudgetItemAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(addSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { tripId, newId, ...input } = parsed.data;
  const result = await addBudgetItemFor(db, coupleSpaceId, tripId, input, newId);
  if (result === "full") return { ok: false, formError: "errors.budgetFull" };
  return result === "added" ? saved() : NOT_FOUND;
}

/** Same fields, with `id` instead of tripId. */
export async function updateBudgetItemAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(updateSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { id, was, ...input } = parsed.data;
  return (await updateBudgetItemFor(db, coupleSpaceId, id, input, was)) ? saved() : NOT_FOUND;
}

/** Field: id. */
export async function deleteBudgetItemAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(deleteSchema, formData);
  if (!parsed.ok) return parsed.state;
  await deleteBudgetItemFor(db, coupleSpaceId, parsed.data.id);
  return saved(); // also when the other person was faster: it is gone
}

/** Fields: tripId, rate (what 100 yen cost, in baht as typed; empty: no rate). */
export async function setRateAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(rateSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { tripId, rate } = parsed.data;
  return (await setRateFor(db, coupleSpaceId, tripId, rate)) ? saved() : NOT_FOUND;
}
