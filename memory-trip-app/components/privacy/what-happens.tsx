import type { TFunction } from "@/lib/i18n";

/** Inside a dialog before a deletion: what goes, what stays, and that it is final. */
export function WhatHappens({ t, goes, stays, children }: {
  t: TFunction;
  goes: string;
  stays?: { partner: string; text: string };
  /** A choice that changes what goes. */
  children?: React.ReactNode;
}) {
  return (
    <div className="mt-4 flex flex-col gap-4">
      <dl className="flex flex-col gap-4">
        <div>
          <dt className="font-semibold text-danger">{t("data.goes")}</dt>
          <dd className="text-soft">{goes}</dd>
        </div>
        {stays && (
          <div>
            <dt className="font-semibold">{t("data.stays", { partner: stays.partner })}</dt>
            <dd className="text-soft">{stays.text}</dd>
          </div>
        )}
      </dl>
      {children}
      <p className="font-medium">{t("data.final")}</p>
    </div>
  );
}
