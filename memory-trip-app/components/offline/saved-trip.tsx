"use client";

import { useEffect, useRef, useState } from "react";
import { canKeepCopy, keepCopy, readCopy, wipeCopy } from "@/features/offline/copy";
import { COPY_PATH, type SavedCopy } from "@/features/offline/types";
import type { MessageKey } from "@/lib/i18n";
import { formatMoment } from "@/components/format";
import { useLocale, useT } from "@/components/i18n/locale-provider";
import { buttonClass } from "@/components/ui/button";

type State = { copy: SavedCopy | null; can: boolean; iPhoneTab: boolean };

/** Safari on an iPhone, not opened from the home screen. Only there does the browser have this word. */
const isIPhoneTab = () => "standalone" in navigator && !navigator.standalone;

/** Keeps a trip on this phone, to read without internet. Without `tripId` (in the settings) it only shows what
 *  is there, or nothing. */
export function SavedTrip({ tripId, hasBookings = false }: { tripId?: string; hasBookings?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const [state, setState] = useState<State | null>(null); // null: still looking
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ key: MessageKey; isError: boolean } | null>(null);
  const [ticked, setTicked] = useState<boolean>(); // undefined: nobody has touched the box
  const block = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void readCopy().then((copy) => setState({ copy, can: canKeepCopy(), iPhoneTab: isIPhoneTab() }));
  }, []);

  if (!state || (!tripId && !state.copy && !message)) return null;
  const { copy, can, iPhoneTab } = state;
  const isThis = copy !== null && copy.tripId === tripId;
  // Booking numbers get onto a phone only if somebody wants that. Saving again keeps to what was chosen before.
  const withBookings = hasBookings && (ticked ?? (isThis && copy.withBookings));

  const save = async () => {
    if (saving || !tripId) return;
    setSaving(true);
    setMessage(null);
    const result = await keepCopy(tripId, withBookings);
    setSaving(false);
    if ("copy" in result) setState({ ...state, copy: result.copy });
    else setMessage({ key: result.error, isError: true });
  };

  const remove = async () => {
    await wipeCopy();
    setState({ ...state, copy: null });
    setMessage({ key: "saved.removed", isError: false });
    block.current?.focus(); // the button is gone
  };

  return (
    <div ref={block} tabIndex={-1} className="flex flex-col items-start gap-3">
      <div role="status" className="flex flex-col gap-3 empty:hidden">
        {copy && (
          <p>
            {isThis
              ? t("saved.when", { when: formatMoment(new Date(copy.savedAt), locale) })
              : t(tripId ? "saved.other" : "saved.which", { title: copy.title })}
            {copy.withBookings && (isThis || !tripId) && ` ${t("saved.with")}`}
            {!copy.withBookings && isThis && hasBookings && ` ${t("saved.without")}`}
          </p>
        )}
        {message && <p className={message.isError ? "text-danger" : undefined}>{t(message.key)}</p>}
      </div>
      {tripId && !can && <p className="note">{t("saved.cannot")}</p>}
      {tripId && can && iPhoneTab && <p className="note">{t("saved.iphone")}</p>}
      {tripId && can && hasBookings && (
        <div className="pb-2">
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              checked={withBookings}
              onChange={(e) => setTicked(e.target.checked)}
              aria-describedby="saved-bookings"
              className="h-5 w-5 shrink-0 accent-[var(--ink)]"
            />
            {t("saved.bookings")}
          </label>
          <p id="saved-bookings" className="max-w-[36rem] pl-8 text-[0.9375rem] text-soft">
            {t("saved.bookings.hint")}
          </p>
        </div>
      )}
      <div className="flex w-full flex-col gap-3 sm:flex-row sm:flex-wrap">
        {tripId && can && (
          <button type="button" onClick={save} aria-disabled={saving} className={buttonClass("secondary")}>
            {t(saving ? "saved.saving" : isThis ? "saved.again" : "saved.save")}
          </button>
        )}
        {copy && (
          <>
            {/* Not a page of the app: the service worker answers. */}
            <a href={COPY_PATH} className={buttonClass("secondary")}>
              {t("saved.open")}
            </a>
            <button type="button" onClick={remove} className={buttonClass("quiet-danger")}>
              {t("saved.remove")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
