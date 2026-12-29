"use client";

import { useRef } from "react";
import { amountToText } from "@/features/budget/money";
import { useT } from "@/components/i18n/locale-provider";
import { buttonClass } from "@/components/ui/button";
import { FormFrame, TextField, useFieldError } from "@/components/ui/fields";
import { useSave, type SaveAction } from "@/components/ui/use-save";

/** What 100 yen cost the couple. Folded away: it is typed in once, and changed now and then. */
export function BudgetRate({
  tripId,
  satangPer100Yen,
  action,
}: {
  tripId: string;
  satangPer100Yen: number | null;
  action: SaveAction;
}) {
  const t = useT();
  const box = useRef<HTMLDetailsElement>(null);
  const onSaved = () => {
    box.current?.querySelector("summary")?.focus();
    box.current?.removeAttribute("open");
  };
  const { state, pending, form } = useSave(action, { onSaved });
  const err = useFieldError(state);
  const isSet = satangPer100Yen !== null;
  return (
    <details ref={box} className="mt-2">
      <summary className="inline-flex min-h-11 cursor-pointer items-center text-accent underline underline-offset-2">
        {t(isSet ? "budget.rate.change" : "budget.rate.open")}
      </summary>
      <div className="max-w-[26rem] pt-2 pb-4">
        {/* A new field when the other person has set another rate: this one would write the old rate back. */}
        <FormFrame key={satangPer100Yen} {...form} state={state}>
          <input type="hidden" name="tripId" value={tripId} />
          <TextField
            name="rate"
            label={t("budget.rate.field")}
            hint={isSet ? `${t("budget.rate.hint")} ${t("budget.rate.clear")}` : t("budget.rate.hint")}
            inputMode="decimal"
            autoComplete="off"
            defaultValue={state.values?.rate ?? amountToText(satangPer100Yen, "THB")}
            error={err("rate")}
          />
          <button type="submit" className={buttonClass("secondary", "self-start")} aria-disabled={pending}>
            {pending ? t("common.saving") : t("budget.save")}
          </button>
        </FormFrame>
      </div>
    </details>
  );
}
