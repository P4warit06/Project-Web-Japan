"use client";

import { tryTranslate } from "@/lib/i18n";
import { useT } from "@/components/i18n/locale-provider";
import { SubmitButton } from "@/components/ui/submit-button";
import { useSave, type SaveAction } from "@/components/ui/use-save";

type Props = { id: string; action: SaveAction; onDeleted: () => void };

/** Deletes one line of the plan, the packing list or the budget. The line belongs to both and does not come back,
 *  so it takes a second tap in another place. */
export function DeleteLine(props: Props) {
  const t = useT();
  return (
    <details className="mt-4 border-t border-rule pt-2">
      <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-danger">
        {t("planner.delete")}
      </summary>
      <ConfirmDeleteLine {...props} />
    </details>
  );
}

/** The second tap. */
export function ConfirmDeleteLine({ id, action, onDeleted }: Props) {
  const t = useT();
  const { state, pending, form } = useSave(action, { onSaved: onDeleted });
  return (
    <form {...form} className="pt-1 pb-2">
      <input type="hidden" name="id" value={id} />
      <SubmitButton label={t("planner.delete.confirm")} pendingLabel={t("common.deleting")} variant="danger" pending={pending} />
      {state.formError && (
        <p role="alert" className="mt-3 font-medium text-danger">
          {tryTranslate(t, state.formError)}
        </p>
      )}
    </form>
  );
}
