"use client";

import Link from "next/link";
import type { BinEntryDTO } from "@/features/bin/types";
import { tryTranslate } from "@/lib/i18n";
import { binName } from "@/components/format";
import { useLocale, useT } from "@/components/i18n/locale-provider";
import { FocusedText } from "@/components/ui/focused-text";
import { firstError, useSave } from "@/components/ui/use-save";
import { BackAgain, BringBack, type BringBackAction } from "./bring-back";

/** The first thing on the page that opens after a deletion: where it is now, and the way back. */
export function BinnedNote({
  entry,
  action,
}: {
  /** Null: it is not in the bin (any more). Then the note is there only to say what has just become of it. */
  entry: BinEntryDTO | null;
  action: BringBackAction;
}) {
  const t = useT();
  const locale = useLocale();
  const saving = useSave(action);
  const { back } = saving.state;
  const error = firstError(saving.state);
  if (!entry && !back && !error) return null;
  return (
    <div className="note mb-6 flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
      {back ? (
        <BackAgain entry={back} />
      ) : entry ? (
        <>
          <FocusedText scroll={false} className="min-w-0 [overflow-wrap:anywhere]">
            {t("bin.done.in", { what: binName(t, entry, locale) })}
          </FocusedText>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <BringBack id={entry.id} saving={saving} />
            <Link href="/bin" className="inline-flex min-h-11 items-center text-accent underline underline-offset-2">
              {t("bin.open")}
            </Link>
          </div>
        </>
      ) : (
        error && <FocusedText>{tryTranslate(t, error)}</FocusedText>
      )}
    </div>
  );
}
