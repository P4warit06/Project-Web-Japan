"use client";

import { useRef, useState } from "react";
import { confirmPartnerAction, declineJoinAction } from "@/features/invite/actions";
import type { JoinRequest as Request } from "@/features/invite/types";
import { useT } from "@/components/i18n/locale-provider";
import { SubmitButton } from "@/components/ui/submit-button";

/** "… wants to join this book. Is this your partner?" Afterwards it says what the answer has done. */
export function JoinRequest({ request }: { request: Request | null }) {
  const t = useT();
  const block = useRef<HTMLDivElement>(null);
  const [answered, setAnswered] = useState<{ id: string; text: string }>();
  const open = request?.id === answered?.id ? null : request;
  if (!open && !answered) return null;

  function show(id: string, text: string) {
    setAnswered({ id, text });
    block.current?.focus(); // the buttons go away: a screen reader goes on with this text
  }
  return (
    <div ref={block} tabIndex={-1} className="note max-w-[36rem]">
      {open ? (
        <>
          <p className="text-base font-medium [overflow-wrap:anywhere]">{t("invite.request", { name: open.name })}</p>
          <p className="mt-1 text-soft">{t("invite.request.hint")}</p>
          <div className="mt-3 mb-1 flex flex-wrap gap-3">
            <form
              action={async (form) => {
                const isIn = await confirmPartnerAction(form);
                show(open.id, isIn ? t("invite.joined", { name: open.name }) : t("invite.gone"));
              }}
            >
              <input type="hidden" name="request" value={open.id} />
              <SubmitButton label={t("invite.yes")} pendingLabel={t("invite.yes.pending")} />
            </form>
            <form
              action={async (form) => {
                const isDeleted = await declineJoinAction(form);
                show(open.id, t(isDeleted ? "invite.declined" : "invite.gone"));
              }}
            >
              <input type="hidden" name="request" value={open.id} />
              <SubmitButton label={t("invite.no")} pendingLabel={t("invite.no.pending")} variant="secondary" />
            </form>
          </div>
        </>
      ) : (
        <p className="text-base [overflow-wrap:anywhere]">{answered?.text}</p>
      )}
    </div>
  );
}
