"use client";

import { useRef, useState } from "react";
import { cancelInviteAction, createInviteAction } from "@/features/invite/actions";
import type { NewInvite } from "@/features/invite/types";
import { formatMoment } from "@/components/format";
import { useLocale, useT } from "@/components/i18n/locale-provider";
import { SubmitButton } from "@/components/ui/submit-button";
import { CopyButton } from "./copy-button";

/** The code, readable this one time, and the two things to send to the partner. */
function FreshInvite({ invite, appLink }: { invite: NewInvite; appLink: string }) {
  const t = useT();
  const locale = useLocale();
  return (
    <>
      <p className="mb-3">{t("invite.howTo")}</p>
      <ol className="mb-5 flex flex-col gap-3">
        <li className="note">
          <p className="mb-2 break-all">{appLink}</p>
          <CopyButton text={appLink} label={t("invite.copyLink")} />
        </li>
        <li className="note">
          <p className="text-2xl font-semibold tracking-wider whitespace-nowrap select-all">{invite.code}</p>
          <p className="mb-2 text-soft">{t("invite.until", { when: formatMoment(invite.expiresAt, locale) })}</p>
          <CopyButton text={invite.code} label={t("invite.copyCode")} />
        </li>
      </ol>
    </>
  );
}

/** Settings, while only one person is in the book. */
export function InvitePartner({ waiting, appLink }: { waiting: boolean; appLink: string }) {
  const t = useT();
  const block = useRef<HTMLDivElement>(null);
  const [fresh, setFresh] = useState<NewInvite | null>(null);
  return (
    <div ref={block} tabIndex={-1} aria-live="polite" className="mt-3 max-w-[26rem]">
      {fresh && <FreshInvite key={fresh.code} invite={fresh} appLink={appLink} />}
      {waiting && !fresh && <p className="mb-3">{t("invite.waiting")}</p>}
      <div className="flex flex-wrap gap-3">
        <form action={async () => setFresh(await createInviteAction())}>
          <SubmitButton
            label={t(waiting ? "invite.newCode" : "invite.create")}
            pendingLabel={t("invite.creating")}
            variant={waiting ? "secondary" : "primary"}
          />
        </form>
        {waiting && (
          <form
            action={async () => {
              await cancelInviteAction();
              setFresh(null);
              block.current?.focus(); // this button goes away: a screen reader goes on here
            }}
          >
            <SubmitButton label={t("invite.cancel")} pendingLabel={t("invite.cancelling")} variant="secondary" />
          </form>
        )}
      </div>
    </div>
  );
}
