"use client";

import Link from "next/link";
import type { LetterDTO } from "@/features/letters/types";
import { useT } from "@/components/i18n/locale-provider";
import { buttonClass } from "@/components/ui/button";
import { FormFrame, TextAreaField, TextField, useFieldError } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/submit-button";
import { useSave, type SaveAction } from "@/components/ui/use-save";

/** Write a letter, or change one that nobody has opened yet. */
export function LetterForm({
  action,
  letter,
  to,
  days,
  cancelHref,
}: {
  action: SaveAction;
  /** Changing: what it says now. */
  letter?: LetterDTO;
  /** The other one in the book. */
  to: { id?: string; name: string };
  /** The first and the last day to choose. Only for the calendar: the server checks the day itself. */
  days: { first: string; last: string };
  cancelHref: string;
}) {
  const t = useT();
  const { state, pending, form } = useSave(action);
  const err = useFieldError(state);
  const was = letter && { day: letter.day, content: letter.content };
  const val = (field: "day" | "content") => state.values?.[field] ?? was?.[field];
  return (
    <FormFrame {...form} state={state} was={was}>
      {letter && <input type="hidden" name="id" value={letter.id} />}
      {to.id && <input type="hidden" name="to" value={to.id} />}
      <TextField
        name="day"
        type="date"
        label={t("letters.field.day")}
        hint={t("letters.field.day.hint")}
        min={days.first}
        max={days.last}
        defaultValue={val("day")}
        error={err("day")}
      />
      <TextAreaField name="content" label={t("letters.field.content")} rows={12} defaultValue={val("content")} error={err("content")} />
      <p className="text-[0.9375rem] text-soft">{t("letters.field.note", { name: to.name })}</p>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Link href={cancelHref} className={buttonClass("secondary")}>
          {t("common.cancel")}
        </Link>
        <SubmitButton label={t("letters.save")} pendingLabel={t("common.saving")} pending={pending} />
      </div>
    </FormFrame>
  );
}
