"use client";

import Link from "next/link";
import type { PlaceDetails } from "@/features/places/types";
import { useT } from "@/components/i18n/locale-provider";
import { buttonClass } from "@/components/ui/button";
import { FormFrame, TextAreaField, TextField, useFieldError } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/submit-button";
import { useSave, type SaveAction } from "@/components/ui/use-save";

/** For a place of a trip, and for one on the wish list. */
export function PlaceForm({
  action,
  tripId,
  place,
  cancelHref,
  saveLabel,
}: {
  action: SaveAction;
  /** None for a wish. */
  tripId?: string;
  place?: PlaceDetails;
  cancelHref: string;
  saveLabel?: string;
}) {
  const t = useT();
  const { state, pending, form } = useSave(action);
  const err = useFieldError(state);
  const was: Record<string, string> | undefined = place && {
    name: place.name,
    address: place.address ?? "",
    note: place.note ?? "",
    latitude: String(place.latitude ?? ""),
    longitude: String(place.longitude ?? ""),
  };
  const val = (field: string) => state.values?.[field] ?? was?.[field] ?? "";
  const coordsOpen = Boolean(val("latitude") || val("longitude") || err("latitude") || err("longitude"));
  return (
    <FormFrame {...form} state={state} was={was}>
      {tripId && <input type="hidden" name="tripId" value={tripId} />}
      {place && <input type="hidden" name="id" value={place.id} />}
      <TextField
        name="name"
        label={t("places.field.name")}
        defaultValue={val("name")}
        error={err("name")}
        maxLength={120}
        placeholder={t("places.field.namePlaceholder")}
      />
      <TextField
        name="address"
        label={t("places.field.address")}
        optional
        defaultValue={val("address")}
        error={err("address")}
      />
      <TextAreaField
        name="note"
        label={t("places.field.note")}
        optional
        rows={4}
        defaultValue={val("note")}
        error={err("note")}
      />
      <details open={coordsOpen} className="rounded-[var(--radius-control)] border border-rule px-4 py-1">
        <summary className="flex min-h-11 cursor-pointer items-center font-medium">
          {t("places.field.coordinates")}
        </summary>
        <div className="grid gap-5 pt-2 pb-4 sm:grid-cols-2">
          <TextField
            name="latitude"
            label={t("places.field.latitude")}
            optional
            inputMode="decimal"
            placeholder="35.6586"
            defaultValue={val("latitude")}
            error={err("latitude")}
          />
          <TextField
            name="longitude"
            label={t("places.field.longitude")}
            optional
            inputMode="decimal"
            placeholder="139.7454"
            defaultValue={val("longitude")}
            error={err("longitude")}
          />
        </div>
      </details>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Link href={cancelHref} className={buttonClass("secondary")}>
          {t("common.cancel")}
        </Link>
        <SubmitButton label={saveLabel ?? t("places.save")} pendingLabel={t("common.saving")} pending={pending} />
      </div>
    </FormFrame>
  );
}
