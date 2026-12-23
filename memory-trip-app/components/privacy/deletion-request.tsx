import { formatDate } from "@/components/format";
import { ConfirmDelete } from "@/components/ui/confirm-delete";
import { SubmitButton } from "@/components/ui/submit-button";
import { agreeToBookDeletionAction, cancelBookDeletionAction } from "@/features/privacy/actions";
import type { TFunction } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { WhatHappens } from "./what-happens";

/** The open question "shall we delete the book?", seen by the one who asked or by the other. */
export function DeletionRequest({ request, partner, t, locale }: {
  request: { mine: boolean; at: string };
  partner: string;
  t: TFunction;
  locale: Locale;
}) {
  const words = { partner, date: formatDate(request.at, locale) };
  return (
    <div className="note max-w-[36rem]">
      <p className="text-base">{t(request.mine ? "data.request.mine" : "data.request.theirs", words)}</p>
      <div className="mt-3 mb-1 flex flex-wrap gap-x-8 gap-y-3">
        <form action={cancelBookDeletionAction}>
          <SubmitButton
            label={t(request.mine ? "data.request.takeBack" : "data.request.keep")}
            pendingLabel={t("data.request.pending")}
            variant="secondary"
          />
        </form>
        {!request.mine && (
          <ConfirmDelete
            action={agreeToBookDeletionAction}
            id="book"
            triggerLabel={t("data.request.agree")}
            title={t("data.agree.dialog")}
            confirmLabel={t("data.deleteAll.confirm")}
            pendingLabel={t("common.deleting")}
            cancelLabel={t("common.cancel")}
          >
            <WhatHappens t={t} goes={t("data.agree.goes")} />
          </ConfirmDelete>
        )}
      </div>
    </div>
  );
}
