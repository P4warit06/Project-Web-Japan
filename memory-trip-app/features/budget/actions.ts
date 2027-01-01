"use server";
import { refresh } from "next/cache";
import { requireMember } from "@/features/auth/dal";
import { parseForm } from "@/features/common/form";
import type { FormState } from "@/features/common/types";
import { db } from "@/lib/db";
import {
  addBudgetItemFor,
  addPaybackFor,
  deleteBudgetItemFor,
  deletePaybackFor,
  setRateFor,
  updateBudgetItemFor,
} from "./core";
import { addSchema, deleteSchema, paybackSchema, rateSchema, updateSchema } from "./schema";
import { BUDGET_PROBLEMS, type BudgetProblem } from "./types";

/** The page then shows what is in the database now, also what the other person has changed meanwhile. */
function saved(): FormState {
  refresh();
  return { ok: true };
}

function problem(what: BudgetProblem): FormState {
  // A line that is gone stays on the page a little longer: the message stands there.
  if (what !== "notFound") refresh();
  return { ok: false, formError: BUDGET_PROBLEMS[what] };
}

/** Fields: tripId, name, category, currency, planned, spent (as typed; at least one of the two), paidById, paidForId
 *  (empty: both). */
export async function addBudgetItemAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(addSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { tripId, newId, ...input } = parsed.data;
  const result = await addBudgetItemFor(db, coupleSpaceId, tripId, input, newId);
  return result === "added" ? saved() : problem(result);
}

/** Same fields, with `id` instead of tripId. */
export async function updateBudgetItemAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(updateSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { id, was, ...input } = parsed.data;
  const result = await updateBudgetItemFor(db, coupleSpaceId, id, input, was);
  return result === "saved" ? saved() : problem(result);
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
  return (await setRateFor(db, coupleSpaceId, tripId, rate)) ? saved() : problem("notFound");
}

/** Fields: tripId, fromId (who gave the money), currency, amount (as typed), last (the newest payback on the page). */
export async function addPaybackAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(paybackSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { tripId, newId, last, ...input } = parsed.data;
  const result = await addPaybackFor(db, coupleSpaceId, tripId, input, { newId, last });
  return result === "added" ? saved() : problem(result);
}

/** Field: id. */
export async function deletePaybackAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { coupleSpaceId } = await requireMember();
  const parsed = parseForm(deleteSchema, formData);
  if (!parsed.ok) return parsed.state;
  await deletePaybackFor(db, coupleSpaceId, parsed.data.id);
  return saved(); // also when the other person was faster: it is gone
}
