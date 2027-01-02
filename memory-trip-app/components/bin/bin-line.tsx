"use client";

import { useId, useState } from "react";
import { BIN_PROBLEMS, type BinEntryDTO } from "@/features/bin/types";
import type { FormState } from "@/features/common/types";
import { binName, binTitle, countLabel } from "@/components/format";
import { useLocale, useT } from "@/components/i18n/locale-provider";
import { buttonClass } from "@/components/ui/button";
import { ConfirmSheet } from "@/components/ui/confirm-sheet";
import { firstError, useSave } from "@/components/ui/use-save";
import type { BinActions, Fate } from "./bin-list";
import { BringBack } from "./bring-back";

/** One thing in the bin. */
export function BinLine({ entry, actions, onFate }: { entry: BinEntryDTO; actions: BinActions; onFate: (fate: Fate) => void }) {
  const t = useT();
  const locale = useLocale();
  const titleId = useId();
  const [asked, setAsked] = useState(false);
  // The other one was faster. The line goes, so it can not say so itself.
  const onFailed = (_sent: FormData, { formError }: FormState) => formError === BIN_PROBLEMS.notFound && onFate("missing");
  const back = useSave(actions.bringBack, { onSaved: () => onFate("back"), onFailed });
  const deletion = useSave(actions.deleteForGood, { onSaved: () => onFate("gone"), onFailed });

  const isTrip = entry.kind === "trip";
  const about = isTrip
    ? [
        t("bin.trip"),
        entry.memories > 0 && countLabel(t, locale, "memories", entry.memories),
        entry.photos > 0 && countLabel(t, locale, "photos", entry.photos),
      ].filter(Boolean).join(", ")
    : t(`bin.${entry.kind}`, { trip: entry.tripTitle });

  return (
    <li className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-rule py-4">
      <div className="min-w-0 flex-[1_1_10rem]">
        <h2 id={titleId} className="voice text-lg leading-[1.4] font-semibold [overflow-wrap:anywhere]">
          {binTitle(t, entry, locale)}
        </h2>
        <p className="text-[0.9375rem] text-soft [overflow-wrap:anywhere]">{about}</p>
        <p className="text-[0.9375rem] text-soft">{countLabel(t, locale, "daysLeft", entry.daysLeft)}</p>
      </div>
      {entry.some.length > 0 && <Pile photos={entry.some} />}
      <div className="flex basis-full flex-wrap items-start gap-x-3 gap-y-2">
        {entry.needsTrip ? (
          <p role={firstError(back.state) ? "alert" : undefined} className="my-auto flex-[1_1_11rem] [overflow-wrap:anywhere]">
            {t("bin.tripFirst", { trip: entry.tripTitle })}
          </p>
        ) : (
          <BringBack id={entry.id} saving={back} describedBy={titleId} />
        )}
        <button type="button" aria-haspopup="dialog" aria-describedby={titleId} className={buttonClass("quiet-danger")} onClick={() => setAsked(true)}>
          {t("bin.delete")}
        </button>
      </div>
      <ConfirmSheet
        open={asked}
        onClose={() => setAsked(false)}
        title={t("bin.delete.title", { what: binName(t, entry, locale) })}
        confirmLabel={t("bin.delete.confirm")}
        saving={deletion}
        fields={<input type="hidden" name="id" value={entry.id} />}
      >
        {t(isTrip ? "bin.delete.bodyTrip" : "bin.delete.body")}
      </ConfirmSheet>
    </li>
  );
}

/** A few prints, as they fell into the box. Only to recognise it: the text beside them says what it is. */
function Pile({ photos }: { photos: BinEntryDTO["some"] }) {
  return (
    <div aria-hidden="true" className="pile">
      {photos.map(({ id, thumbUrl }) => (
        <span key={id} className="print">
          <span className="print-frame block aspect-square">
            {/* plain <img>: photos need the session cookie, see Photo in photo.tsx */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl} alt="" width={160} height={160} loading="lazy" decoding="async" className="block h-full w-full object-cover" />
          </span>
        </span>
      ))}
    </div>
  );
}
