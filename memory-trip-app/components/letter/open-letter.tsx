"use client";

import { tryTranslate } from "@/lib/i18n";
import { useT } from "@/components/i18n/locale-provider";
import { SubmitButton } from "@/components/ui/submit-button";
import { firstError, useSave, type SaveAction } from "@/components/ui/use-save";

/** The button for a letter whose day has come. `action` goes on to the letter. */
export function OpenLetter({ id, action }: { id: string; action: SaveAction }) {
  const t = useT();
  const { state, pending, form } = useSave(action);
  const problem = firstError(state);
  return (
    <form {...form} className="relative mt-3">
      <input type="hidden" name="id" value={id} />
      <SubmitButton label={t("letters.open")} pendingLabel={t("letters.opening")} pending={pending} />
      {problem && (
        <p role="alert" className="mt-2 font-medium text-danger">
          {tryTranslate(t, problem)}
        </p>
      )}
    </form>
  );
}
