"use client";

import Link from "next/link";
import { useT } from "@/components/i18n/locale-provider";
import { toDateInput } from "@/components/format";
import { buttonClass } from "@/components/ui/button";
import { FormFrame, TextAreaField, TextField, useFieldError } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/submit-button";
import { useSave, type SaveAction } from "@/components/ui/use-save";

type Initial = {
  id: string;
  title: string;
  description: string | null;
  startDate: string | null;
  endDate: string | null;
};

export function TripForm({
  action,
  trip,
  cancelHref,
}: {
  action: SaveAction;
  trip?: Initial;
  cancelHref: string;
}) {
  const t = useT();
  const { state, pending, form } = useSave(action);
  const err = useFieldError(state);
  const was: Record<string, string> | undefined = trip && {
    title: trip.title,
    description: trip.description ?? "",
    startDate: toDateInput(trip.startDate),
    endDate: toDateInput(trip.endDate),
  };
  const val = (field: string) => state.values?.[field] ?? was?.[field] ?? "";
  return (
    <FormFrame {...form} state={state} was={was}>
      {trip && <input type="hidden" name="id" value={trip.id} />}
      <TextField
        name="title"
        label={t("trips.field.title")}
        defaultValue={val("title")}
        error={err("title")}
        maxLength={120}
        placeholder={t("trips.field.titlePlaceholder")}
      />
      <TextAreaField
        name="description"
        label={t("trips.field.description")}
        optional
        rows={4}
        defaultValue={val("description")}
        error={err("description")}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField
          name="startDate"
          type="date"
          label={t("trips.field.startDate")}
          optional
          defaultValue={val("startDate")}
          error={err("startDate")}
        />
        <TextField
          name="endDate"
          type="date"
          label={t("trips.field.endDate")}
          optional
          defaultValue={val("endDate")}
          error={err("endDate")}
        />
        {trip?.startDate && <p className="text-[0.9375rem] text-soft sm:col-span-2">{t("trips.planMovesToo")}</p>}
      </div>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Link href={cancelHref} className={buttonClass("secondary")}>
          {t("common.cancel")}
        </Link>
        <SubmitButton label={t("trips.save")} pendingLabel={t("common.saving")} pending={pending} />
      </div>
    </FormFrame>
  );
}
