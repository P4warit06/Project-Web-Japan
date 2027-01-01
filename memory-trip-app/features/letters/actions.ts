"use server";
import { redirect } from "next/navigation";
import { parseForm, rawFormValues } from "@/features/common/form";
import type { FormState } from "@/features/common/types";
import { currentActor } from "@/features/privacy/service";
import { db } from "@/lib/db";
import { getTimeZone } from "@/lib/today";
import { createLetterFor, deleteLetterFor, openLetterFor, updateLetterFor } from "./core";
import { createLetterSchema, oneLetterSchema, updateLetterSchema } from "./schema";
import type { LetterProblem } from "./types";

const LIST = "/letters";

/** What is wrong with the day is said at its field, everything else above the form. */
const refused = (problem: LetterProblem, formData: FormData): FormState => ({
  ok: false,
  values: rawFormValues(formData),
  ...(problem === "letters.badDay" ? { fieldErrors: { day: problem } } : { formError: problem }),
});

/** Fields: to (hidden: for whom), day, content. Redirects to the letter. */
export async function createLetterAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const [actor, timeZone] = await Promise.all([currentActor(), getTimeZone()]);
  const parsed = parseForm(createLetterSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { to, newId, ...input } = parsed.data;
  const result = await createLetterFor(db, actor, to, input, { timeZone }, newId);
  if ("problem" in result) return refused(result.problem, formData);
  redirect(`${LIST}/${result.id}`);
}

/** Same fields, with `id` instead of `to`. */
export async function updateLetterAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const [actor, timeZone] = await Promise.all([currentActor(), getTimeZone()]);
  const parsed = parseForm(updateLetterSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { id, was, ...input } = parsed.data;
  const problem = await updateLetterFor(db, actor, id, input, { timeZone }, was);
  if (problem) return refused(problem, formData);
  redirect(`${LIST}/${id}`);
}

/** Hidden field `id`. Redirects to the letter, which is open now. */
export async function openLetterAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const actor = await currentActor();
  const parsed = parseForm(oneLetterSchema, formData);
  if (!parsed.ok) return parsed.state;
  const problem = await openLetterFor(db, actor, parsed.data.id);
  if (problem) return { ok: false, formError: problem };
  redirect(`${LIST}/${parsed.data.id}`);
}

/** Hidden field `id`. Takes back what nobody has opened, or deletes what one has opened oneself. Redirects to the list,
 *  or to the letter if it was opened at the last moment: that page says so. */
export async function deleteLetterAction(formData: FormData): Promise<void> {
  const actor = await currentActor();
  const parsed = parseForm(oneLetterSchema, formData);
  if (!parsed.ok) redirect(LIST);
  const { id } = parsed.data;
  redirect((await deleteLetterFor(db, actor, id)) ? LIST : `${LIST}/${id}`);
}
