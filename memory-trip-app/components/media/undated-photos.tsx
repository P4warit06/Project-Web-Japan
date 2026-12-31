"use client";

import { useRef, useState } from "react";
import type { MediaDTO } from "@/features/media/types";
import { everyDay } from "@/features/plan/days";
import type { TripHead } from "@/features/trips/types";
import { tryTranslate } from "@/lib/i18n";
import { countLabel, formatDay } from "@/components/format";
import { useLocale, useT } from "@/components/i18n/locale-provider";
import { SubmitButton } from "@/components/ui/submit-button";
import { firstError, useRefocus, useSave, type SaveAction } from "@/components/ui/use-save";
import { Photo } from "./photo";

const ANOTHER = "another";

/** Phones often leave the date out when they hand a photo to a web page. Then the app does not guess, it asks: one
 *  day for as many photos as you like. Quiet while nobody asks for it, and open when such photos have just come in. */
export function UndatedPhotos({
  trip,
  photos,
  today,
  action,
}: {
  trip: Pick<TripHead, "title" | "startDate" | "endDate">;
  photos: MediaDTO[];
  today: string;
  action: SaveAction;
}) {
  const t = useT();
  const locale = useLocale();
  const days = (everyDay(trip) ?? []).filter((day) => day <= today);
  const [chosen, setChosen] = useState(days.length === 1 ? days[0] : days.length > 0 ? "" : ANOTHER);
  const [anotherDay, setAnotherDay] = useState("");
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set()); // those that stay out this time
  const [saved, setSaved] = useState("");

  const [known, setKnown] = useState(photos.length);
  const [open, setOpen] = useState(false);
  if (known !== photos.length) {
    setKnown(photos.length);
    if (photos.length > known) setOpen(true);
  }

  const summary = useRef<HTMLElement>(null);
  const answer = useRef<HTMLParagraphElement>(null);
  const refocus = useRefocus(summary, answer);
  const { state, pending, form } = useSave(action, {
    onSaved: (sent) => {
      const day = formatDay(String(sent.get("day")), locale, true);
      setSaved(t("media.day.saved", { photos: countLabel(t, locale, "photos", sent.getAll("photo").length), day }));
      setLeft(new Set());
      refocus();
    },
  });
  const error = pending ? undefined : firstError(state);
  const allTicked = left.size === 0;

  const tick = (id: string, on: boolean) => {
    const next = new Set(left);
    if (on) next.delete(id);
    else next.add(id);
    setLeft(next);
  };

  return (
    <div className="not-empty:mt-4">
      {photos.length > 0 && (
        <details className="note" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
          <summary ref={summary} className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-3 font-medium">
            {t("media.undated", { photos: countLabel(t, locale, "photos", photos.length) })}
            <span className="text-accent underline underline-offset-2">{t("media.day.choose")}</span>
          </summary>
          <form {...form} className="flex flex-col gap-4 pt-2 pb-1 text-base">
            <input type="hidden" name="day" value={chosen === ANOTHER ? anotherDay : chosen} />
            <fieldset>
              <legend className="mb-1.5">{t("media.day.which")}</legend>
              <ul className="grid max-h-[50dvh] grid-cols-4 gap-2 overflow-y-auto p-1 sm:grid-cols-6 md:grid-cols-8">
                {photos.map((photo, i) => (
                  <li key={photo.id} className="relative aspect-square">
                    <label className="block h-full w-full cursor-pointer">
                      <Photo
                        media={photo}
                        alt={t("media.alt", { title: trip.title, n: i + 1 })}
                        className={left.has(photo.id) ? "opacity-35" : ""}
                      />
                      <span className="absolute top-0 left-0 flex bg-paper p-1">
                        <input
                          type="checkbox"
                          name="photo"
                          value={photo.id}
                          checked={!left.has(photo.id)}
                          onChange={(e) => tick(photo.id, e.target.checked)}
                          className="h-5 w-5 accent-[var(--ink)]"
                        />
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              {photos.length > 1 && (
                <button
                  type="button"
                  className="btn btn-ghost -ml-2"
                  onClick={() => setLeft(new Set(allTicked ? photos.map((photo) => photo.id) : []))}
                >
                  {t(allTicked ? "media.day.tickNone" : "media.day.tickAll")}
                </button>
              )}
            </fieldset>
            <fieldset>
              <legend className="mb-1.5">{t("media.day.field")}</legend>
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
                  className="control mt-2 !w-auto min-w-44"
                />
              )}
            </fieldset>
            {error && (
              <p role="alert" className="font-medium text-danger">
                {tryTranslate(t, error)}
              </p>
            )}
            <SubmitButton label={t("media.day.save")} pendingLabel={t("common.saving")} pending={pending} className="self-start" />
          </form>
        </details>
      )}
      <p ref={answer} role="status" tabIndex={-1} className="not-empty:mt-2 text-[0.9375rem] font-medium">
        {saved}
      </p>
    </div>
  );
}
