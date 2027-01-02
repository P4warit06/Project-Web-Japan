"use client";

import type { FormState } from "@/features/common/types";
import { tryTranslate } from "@/lib/i18n";
import { useT } from "@/components/i18n/locale-provider";
import { buttonClass } from "./button";
import { Sheet } from "./sheet";
import { SubmitButton } from "./submit-button";
import { firstError, type useSave } from "./use-save";

/** "Cancel", and the button that does it. "Cancel" comes first, so it has the focus when the question opens. */
export function SheetButtons({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const t = useT();
  return (
    <div className="mt-1 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
      <button type="button" className={buttonClass("secondary")} onClick={onClose}>
        {t("common.cancel")}
      </button>
      {children}
    </div>
  );
}

/** The question before a deletion on a page that stays open. (`ConfirmDelete` is for one that leads to another page.) */
export function ConfirmSheet<S extends FormState>({
  open,
  onClose,
  title,
  confirmLabel,
  saving: { state, pending, form },
  fields,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Without it there is nothing to confirm (any more). */
  confirmLabel?: string;
  saving: ReturnType<typeof useSave<S>>;
  /** Hidden fields: what is deleted. */
  fields: React.ReactNode;
  /** What it means. */
  children: React.ReactNode;
}) {
  const t = useT();
  const error = pending ? undefined : firstError(state);
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <form {...form} className="flex flex-col gap-5">
        {fields}
        <div className="text-soft">{children}</div>
        {error && (
          <p role="alert" className="font-medium text-danger">
            {tryTranslate(t, error)}
          </p>
        )}
        <SheetButtons onClose={onClose}>
          {confirmLabel && <SubmitButton label={confirmLabel} pendingLabel={t("common.deleting")} variant="danger" pending={pending} />}
        </SheetButtons>
      </form>
    </Sheet>
  );
}
