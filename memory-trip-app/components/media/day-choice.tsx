"use client";

import { useState } from "react";
import { everyDay } from "@/features/plan/days";
import type { TripHead } from "@/features/trips/types";
import { formatDay } from "@/components/format";
import { useLocale, useT } from "@/components/i18n/locale-provider";

const ANOTHER = "another";

/** On which day were these photos taken? The days of the trip to tap on, and any other one. The form gets the field
 *  `day`. Only a trip of one day has an answer from the start: the app does not guess. */
export function DayChoice({ trip, today }: { trip: Pick<TripHead, "startDate" | "endDate">; today: string }) {
  const t = useT();
  const locale = useLocale();
  const days = (everyDay(trip) ?? []).filter((day) => day <= today);
  const [chosen, setChosen] = useState(days.length === 1 ? days[0] : days.length > 0 ? "" : ANOTHER);
  const [anotherDay, setAnotherDay] = useState("");
  return (
    <fieldset>
      <legend className="mb-1.5">{t("media.day.field")}</legend>
      <input type="hidden" name="day" value={chosen === ANOTHER ? anotherDay : chosen} />
      {days.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {[...days, ANOTHER].map((day) => (
            <label key={day} className="relative">
              <input
                type="radio"
                name="choice"
                value={day}
                required
                checked={chosen === day}
                onChange={() => setChosen(day)}
                className="chip-input sr-only"
              />
              <span className="chip">{day === ANOTHER ? t("media.day.another") : formatDay(day, locale)}</span>
            </label>
          ))}
        </div>
      )}
      {chosen === ANOTHER && (
        <input
          type="date"
          required
          max={today}
          value={anotherDay}
          onChange={(e) => setAnotherDay(e.target.value)}
          aria-label={t("media.day.field")}
          className="control mt-2 !w-auto min-w-[min(11rem,100%)]"
        />
      )}
    </fieldset>
  );
}
