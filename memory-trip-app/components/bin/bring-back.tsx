"use client";

import Link from "next/link";
import type { BinEntryDTO, BringBackState } from "@/features/bin/types";
import { tryTranslate } from "@/lib/i18n";
import { binHref, binName } from "@/components/format";
import { useLocale, useT } from "@/components/i18n/locale-provider";
import { FocusedText } from "@/components/ui/focused-text";
import { SubmitButton } from "@/components/ui/submit-button";
import { firstError, type SaveAction, type useSave } from "@/components/ui/use-save";

export type BringBackAction = SaveAction<BringBackState>;

/** The button that brings something back from the bin, and why it did not work. */
export function BringBack({
  id,
  saving: { state, pending, form },
  describedBy,
}: {
  /** Of the entry in the bin. */
  id: string;
  /** useSave with a BringBackAction. */
  saving: ReturnType<typeof useSave<BringBackState>>;
  describedBy?: string;
}) {
  const t = useT();
  const error = pending ? undefined : firstError(state);
  return (
    <form {...form}>
      <input type="hidden" name="id" value={id} />
      <SubmitButton label={t("bin.bringBack")} pendingLabel={t("bin.bringingBack")} variant="secondary" pending={pending} describedBy={describedBy} />
      {error && (
        <p role="alert" className="mt-2 font-medium text-danger">
          {tryTranslate(t, error)}
        </p>
      )}
    </form>
  );
}

/** What has come back, and the way there. */
export function BackAgain({ entry }: { entry: BinEntryDTO }) {
  const t = useT();
  const locale = useLocale();
  return (
    <>
      <FocusedText className="[overflow-wrap:anywhere]">{t("bin.done.back", { what: binName(t, entry, locale) })}</FocusedText>
      <Link href={binHref(entry)} className="-my-2 inline-flex min-h-11 items-center text-accent underline underline-offset-2">
        {t("bin.show")}
      </Link>
    </>
  );
}
