"use client";

import Link from "next/link";
import type { TripHead } from "@/features/trips/types";
import type { WishName } from "@/features/wishes/types";
import { useT } from "@/components/i18n/locale-provider";
import { CloseLink } from "@/components/ui/close-link";
import { FormFrame, SelectField, useFieldError } from "@/components/ui/fields";
import { FocusedText } from "@/components/ui/focused-text";
import { SubmitButton } from "@/components/ui/submit-button";
import { useSave, type SaveAction } from "@/components/ui/use-save";

export type TripChoice = Pick<TripHead, "id" | "title">;

/** "Take it into a trip": which one? */
export function TakeForm({
  wish,
  trips,
  likelyTrip,
  action,
  onTaken,
  onClose,
}: {
  wish: WishName;
  trips: TripChoice[];
  likelyTrip?: string;
  action: SaveAction;
  onTaken: (trip: TripChoice) => void;
  onClose: () => void;
}) {
  const t = useT();
  const { state, pending, form } = useSave(action, {
    onSaved: (sent) => {
      const trip = trips.find(({ id }) => id === sent.get("tripId"));
      if (trip) onTaken(trip);
    },
  });
  const error = useFieldError(state)("tripId");

  return (
    <div
      role="group"
      aria-label={`${t("wishes.take")}: ${wish.name}`}
      className="col-span-full mt-5 rounded-[var(--radius-control)] border border-soft bg-surface p-4 sm:col-start-2"
    >
      {trips.length === 0 ? (
        <>
          <FocusedText className="mb-3">{t("wishes.needTrip")}</FocusedText>
          <div className="flex flex-wrap gap-3">
            <Link href="/trips/new" className="btn btn-primary">
              {t("trips.new")}
            </Link>
            <CloseLink label={t("common.cancel")} onClick={onClose} />
          </div>
        </>
      ) : (
        <FormFrame {...form} state={state}>
          <input type="hidden" name="id" value={wish.id} />
          <SelectField
            name="tripId"
            label={t("wishes.take.which")}
            options={trips.map(({ id, title }) => ({ value: id, label: title }))}
            defaultValue={state.values?.tripId ?? likelyTrip}
            error={error}
            autoFocus
          />
          <div className="flex flex-wrap gap-3">
            <SubmitButton label={t("wishes.take.save")} pendingLabel={t("common.saving")} pending={pending} />
            <CloseLink label={t("common.cancel")} onClick={onClose} />
          </div>
        </FormFrame>
      )}
    </div>
  );
}
