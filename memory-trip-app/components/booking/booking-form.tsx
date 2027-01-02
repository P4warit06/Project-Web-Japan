"use client";

import Link from "next/link";
import { useState } from "react";
import { BOOKING_KINDS, type BookingDTO, type BookingKind } from "@/features/bookings/types";
import { addDays } from "@/features/plan/days";
import { endNames, formatClock } from "@/components/format";
import { useT } from "@/components/i18n/locale-provider";
import { buttonClass } from "@/components/ui/button";
import { ChipField, FormFrame, TextAreaField, TextField, useFieldError } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/submit-button";
import { useSave, type SaveAction } from "@/components/ui/use-save";

const clock = (minutes: number | null) => (minutes === null ? "" : formatClock(minutes));

/** What the fields hold for a booking that is there already. */
const fieldsOf = ({ kind, title, day, startsAt, endDay, endsAt, number, address, note }: BookingDTO): Record<string, string> => ({
  kind,
  title,
  day,
  startsAt: clock(startsAt),
  endDay: endDay ?? "",
  endsAt: clock(endsAt),
  number: number ?? "",
  address: address ?? "",
  note: note ?? "",
});

/** A day and its time. Next to each other, or with very large letters below each other. */
function DayAndTime({ legend, children }: { legend: string; children: [React.ReactNode, React.ReactNode] }) {
  return (
    <fieldset>
      <legend className="voice mb-1.5 text-lg font-semibold">{legend}</legend>
      <div className="flex flex-wrap gap-x-3 gap-y-5">
        <div className="flex-[1_1_9rem]">{children[0]}</div>
        <div className="flex-[1_1_7rem]">{children[1]}</div>
      </div>
    </fieldset>
  );
}

export function BookingForm({
  action,
  tripId,
  booking,
  firstDay = "",
  cancelHref,
  hint,
}: {
  action: SaveAction;
  tripId: string;
  booking?: BookingDTO;
  /** For a new one: of the trip. */
  firstDay?: string;
  cancelHref: string;
  /** Above the buttons. */
  hint?: string;
}) {
  const t = useT();
  const { state, pending, form } = useSave(action);
  const err = useFieldError(state);
  const was = booking && fieldsOf(booking);
  const val = (field: string) => state.values?.[field] ?? was?.[field] ?? "";
  const [picked, setPicked] = useState<string>();
  const [pickedDay, setPickedDay] = useState<string>();
  const kind = BOOKING_KINDS.find((one) => one === (picked ?? val("kind")));
  const day = pickedDay ?? (val("day") || firstDay);
  const ends = endNames(t, kind ?? "other");
  // A flight over the date line lands on the day before.
  const firstEnd = kind === "flight" && day ? addDays(day, -1) : day;

  return (
    <FormFrame {...form} state={state} was={was}>
      <input type="hidden" name="tripId" value={tripId} />
      {booking && <input type="hidden" name="id" value={booking.id} />}
      <ChipField
        name="kind"
        label={t("bookings.field.kind")}
        value={kind}
        onPick={setPicked}
        options={BOOKING_KINDS.map((value: BookingKind) => ({ value, label: t(`bookings.kind.${value}`) }))}
        error={err("kind")}
      />
      <TextField
        name="title"
        label={t("bookings.field.title")}
        defaultValue={val("title")}
        error={err("title")}
        maxLength={120}
        placeholder={kind && t(`bookings.example.${kind}`)}
        autoComplete="off"
      />
      <DayAndTime legend={ends.start}>
        <TextField
          name="day"
          type="date"
          label={t("plan.field.day")}
          defaultValue={val("day") || firstDay}
          onChange={(e) => setPickedDay(e.target.value)}
          error={err("day")}
        />
        <TextField name="startsAt" type="time" label={t("plan.field.time")} optional defaultValue={val("startsAt")} error={err("startsAt")} />
      </DayAndTime>
      <div>
        <DayAndTime legend={ends.end}>
          <TextField
            name="endDay"
            type="date"
            label={t("plan.field.day")}
            optional
            min={firstEnd || undefined}
            defaultValue={val("endDay")}
            error={err("endDay")}
          />
          <TextField name="endsAt" type="time" label={t("plan.field.time")} optional defaultValue={val("endsAt")} error={err("endsAt")} />
        </DayAndTime>
        <p className="mt-1.5 text-[0.9375rem] text-soft">{t("bookings.field.times")}</p>
      </div>
      <TextField
        name="number"
        label={t("bookings.field.number")}
        hint={t("bookings.field.number.hint")}
        optional
        defaultValue={val("number")}
        error={err("number")}
        maxLength={60}
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
      />
      <TextField
        name="address"
        label={t("places.field.address")}
        optional
        defaultValue={val("address")}
        error={err("address")}
        maxLength={300}
        autoComplete="off"
      />
      <TextAreaField name="note" label={t("places.field.note")} optional rows={4} defaultValue={val("note")} error={err("note")} />
      {hint && <p className="note">{hint}</p>}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Link href={cancelHref} className={buttonClass("secondary")}>
          {t("common.cancel")}
        </Link>
        <SubmitButton label={t("bookings.save")} pendingLabel={t("common.saving")} pending={pending} />
      </div>
    </FormFrame>
  );
}
