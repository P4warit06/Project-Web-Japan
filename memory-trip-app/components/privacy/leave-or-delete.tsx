import { countLabel } from "@/components/format";
import { ConfirmDelete } from "@/components/ui/confirm-delete";
import { leaveBookAction, requestBookDeletionAction } from "@/features/privacy/actions";
import type { TFunction } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { WhatHappens } from "./what-happens";

/** Folded away, so that nothing dangerous lies next to the download button. */
export function LeaveOrDelete({ partner, myPhotos, canAsk, t, locale }: {
  /** Null when nobody else is in the book. */
  partner: string | null;
  myPhotos: number;
  /** False while there is already a request. */
  canAsk: boolean;
  t: TFunction;
  locale: Locale;
}) {
  return (
    <details>
      <summary className="inline-flex min-h-11 cursor-pointer items-center text-accent underline underline-offset-2">
        {t("data.end.show")}
      </summary>
      <div className="mt-3 flex flex-col gap-8 border-l-2 border-rule pl-4">
        <div>
          <h3 className="font-semibold">{t("data.leave.title")}</h3>
          <p className="mb-3 max-w-[34rem] text-soft">
            {partner === null ? t("data.leaveAlone.body") : t("data.leave.body", { partner })}
          </p>
          {partner === null ? <LeaveAlone t={t} /> : <LeaveToPartner partner={partner} myPhotos={myPhotos} t={t} locale={locale} />}
        </div>
        {partner !== null && canAsk && (
          <div>
            <h3 className="font-semibold">{t("data.delete.title")}</h3>
            <p className="mb-3 max-w-[34rem] text-soft">{t("data.delete.body", { partner })}</p>
            <ConfirmDelete
              action={requestBookDeletionAction}
              id="ask"
              triggerLabel={t("data.delete.button", { partner })}
              title={t("data.delete.dialog", { partner })}
              body={t("data.delete.explain", { partner })}
              confirmLabel={t("data.delete.confirm", { partner })}
              pendingLabel={t("data.delete.pending")}
              cancelLabel={t("common.cancel")}
            />
          </div>
        )}
      </div>
    </details>
  );
}

// `alone` tells the action what this page has said. If that is no longer true, it does nothing.

function LeaveToPartner({ partner, myPhotos, t, locale }: { partner: string; myPhotos: number; t: TFunction; locale: Locale }) {
  const canDeletePhotos = myPhotos > 0;
  return (
    <ConfirmDelete
      key="partner"
      action={leaveBookAction}
      id="leave"
      extraFields={{ alone: "no" }}
      triggerLabel={t("data.leave.button")}
      title={t("data.leave.dialog")}
      confirmLabel={t("data.leave.confirm")}
      pendingLabel={t("common.deleting")}
      cancelLabel={t("common.cancel")}
    >
      <WhatHappens t={t} goes={t("data.leave.goes")} stays={{ partner, text: t(canDeletePhotos ? "data.leave.staysChoice" : "data.leave.stays") }}>
        {canDeletePhotos && (
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" name="deleteMyPhotos" className="h-5 w-5 shrink-0 accent-danger" />
            {t("data.leave.photos", { photos: countLabel(t, locale, "photos", myPhotos) })}
          </label>
        )}
      </WhatHappens>
    </ConfirmDelete>
  );
}

function LeaveAlone({ t }: { t: TFunction }) {
  return (
    <ConfirmDelete
      key="alone"
      action={leaveBookAction}
      id="leave"
      extraFields={{ alone: "yes" }}
      triggerLabel={t("data.leave.button")}
      title={t("data.leaveAlone.dialog")}
      confirmLabel={t("data.deleteAll.confirm")}
      pendingLabel={t("common.deleting")}
      cancelLabel={t("common.cancel")}
    >
      <WhatHappens t={t} goes={t("data.leaveAlone.goes")} />
    </ConfirmDelete>
  );
}
