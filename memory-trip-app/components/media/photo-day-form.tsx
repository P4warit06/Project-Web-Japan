"use client";

import { useRef, useState } from "react";
import { useLocale, useT } from "@/components/i18n/locale-provider";
import { firstError, useRefocus, useSave, type SaveAction } from "@/components/ui/use-save";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatDay } from "@/components/format";
import { tryTranslate } from "@/lib/i18n";

/** On the page of a photo: the day it was taken, and the way to change it. */
export function PhotoDayForm({ id, takenAt, today, action }: { id: string; takenAt: string | null; today: string; action: SaveAction }) {
  const t = useT();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const line = useRef<HTMLParagraphElement>(null);
  const refocus = useRefocus(line);
  const { state, pending, form } = useSave(action, {
    onSaved: () => {
      setOpen(false);
      refocus();
    },
  });
  const error = pending ? undefined : firstError(state);
  const day = takenAt?.slice(0, 10) ?? "";
  return (
    <div className="mt-4">
      <p ref={line} tabIndex={-1} className="font-medium">
        {day ? t("media.takenOn", { day: formatDay(day, locale, true) }) : t("media.noDay")}
      </p>
      {open ? (
        <form {...form} className="mt-2 flex flex-col gap-1.5">
          <input type="hidden" name="photo" value={id} />
          <label htmlFor="day" className="font-medium">
            {t("media.day.field")}
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id="day"
              name="day"
              type="date"
              max={today}
              defaultValue={day}
              autoFocus
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "day-error day-hint" : "day-hint"}
              className="control !w-auto min-w-[min(11rem,100%)]"
            />
            <SubmitButton label={t("media.day.save")} pendingLabel={t("common.saving")} pending={pending} />
            <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
              {t("common.cancel")}
            </button>
          </div>
          {error && (
            <p id="day-error" role="alert" className="font-medium text-danger">
              {tryTranslate(t, error)}
            </p>
          )}
          <p id="day-hint" className="text-[0.9375rem] text-soft">
            {t("media.day.empty")}
          </p>
        </form>
      ) : (
        <button type="button" className="btn btn-ghost -ml-2" onClick={() => setOpen(true)}>
          {day ? t("media.day.change") : t("media.day.choose")}
        </button>
      )}
    </div>
  );
}
