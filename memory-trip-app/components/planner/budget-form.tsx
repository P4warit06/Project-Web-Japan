"use client";

import type { Person } from "@/features/auth/types";
import { amountToText } from "@/features/budget/money";
import { BUDGET_CATEGORIES, CURRENCIES, MAX_BUDGET_NAME, type BudgetItemDTO } from "@/features/budget/types";
import { useT } from "@/components/i18n/locale-provider";
import { buttonClass } from "@/components/ui/button";
import { ChipField, FormFrame, SelectField, TextField, useFieldError } from "@/components/ui/fields";
import { useSave, type SaveAction } from "@/components/ui/use-save";
import { PersonField } from "./person-field";

/** One line of the budget, new or already there. The amounts are sent as typed; the server reads them. */
export function BudgetForm({
  action,
  target,
  item,
  people,
  unsaved,
  onSaved,
  onCancel,
}: {
  action: SaveAction;
  /** The trip a new line is for, or the line that changes. */
  target: { name: "tripId" | "id"; value: string };
  item?: BudgetItemDTO;
  people: Person[];
  /** Somebody has tried to go on without saving. */
  unsaved: boolean;
  onSaved: (name: string) => void;
  onCancel?: () => void;
}) {
  const t = useT();
  const { state, pending, form } = useSave(action, { onSaved: (sent) => onSaved(String(sent.get("name")).trim()) });
  const err = useFieldError(state);
  const was: Record<string, string> | undefined = item && {
    name: item.name,
    category: item.category,
    currency: item.currency,
    planned: amountToText(item.planned, item.currency),
    spent: amountToText(item.spent, item.currency),
    // Somebody who is alone in the book is not asked, and nothing about that changes.
    ...(people.length > 1 && { paidById: item.paidById ?? "", paidForId: item.paidForId ?? "" }),
  };
  const val = (field: string, init = "") => state.values?.[field] ?? was?.[field] ?? init;
  return (
    <FormFrame {...form} state={state} was={was} keep unsaved={unsaved}>
      <input type="hidden" name={target.name} value={target.value} />
      <TextField
        name="name"
        label={t("budget.field.name")}
        placeholder={t("budget.field.namePlaceholder")}
        defaultValue={val("name")}
        maxLength={MAX_BUDGET_NAME}
        autoComplete="off"
        error={err("name")}
      />
      <SelectField
        name="category"
        label={t("budget.field.category")}
        defaultValue={val("category", BUDGET_CATEGORIES[0])}
        options={BUDGET_CATEGORIES.map((value) => ({ value, label: t(`budget.category.${value}`) }))}
        error={err("category")}
      />
      <ChipField
        name="currency"
        label={t("budget.field.currency")}
        defaultValue={val("currency", CURRENCIES[0])}
        options={CURRENCIES.map((value) => ({ value, label: t(`budget.currency.${value}`) }))}
      />
      <div>
        <div className="grid grid-cols-2 items-start gap-3">
          {(["planned", "spent"] as const).map((field) => (
            <TextField
              key={field}
              name={field}
              label={t(`budget.column.${field}`)}
              inputMode="decimal"
              autoComplete="off"
              defaultValue={val(field)}
              error={err(field)}
            />
          ))}
        </div>
        <p className="mt-1.5 text-[0.9375rem] text-soft">{t("budget.field.amounts")}</p>
      </div>
      <PersonField name="paidById" label={t("budget.field.paidBy")} people={people} personId={val("paidById")} />
      <PersonField
        name="paidForId"
        label={t("budget.field.paidFor")}
        hint={t("budget.field.half")}
        people={people}
        personId={val("paidForId")}
      />
      <div className="flex flex-wrap gap-3">
        <button type="submit" className={buttonClass("primary")} aria-disabled={pending}>
          {pending ? t("common.saving") : t("budget.save")}
        </button>
        {onCancel && (
          <button type="button" className={buttonClass("secondary")} onClick={onCancel}>
            {t("common.cancel")}
          </button>
        )}
      </div>
    </FormFrame>
  );
}
