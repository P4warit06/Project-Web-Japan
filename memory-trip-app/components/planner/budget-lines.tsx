"use client";

import { useEffect, useId, useRef, useState } from "react";
import { sumsOf } from "@/features/budget/sums";
import { BUDGET_CATEGORIES, CURRENCIES, type BudgetCategory, type BudgetItemDTO } from "@/features/budget/types";
import { tryTranslate } from "@/lib/i18n";
import { formatMoney } from "@/components/format";
import { useLocale, useT } from "@/components/i18n/locale-provider";
import { buttonClass } from "@/components/ui/button";
import { PlusIcon } from "@/components/ui/icons";
import { BudgetForm } from "./budget-form";
import { amountClass } from "./budget-sums";
import { useSave, type SaveAction } from "./use-save";

const NEW = "new"; // no line has this id
export type BudgetLineActions = { add: SaveAction; update: SaveAction; remove: SaveAction };

/** The lines, sorted into their categories, and the form for one of them at a time. */
export function BudgetLines({ tripId, items, actions }: { tripId: string; items: BudgetItemDTO[]; actions: BudgetLineActions }) {
  const t = useT();
  const [open, setOpen] = useState<string | null>(null);
  const [added, setAdded] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const formId = useId();
  const hintId = useId();
  const isEmpty = items.length === 0;
  const isNew = isEmpty || open === NEW;

  // The form of a new or a deleted line goes, and the focus with it.
  const lostFocus = useRef(false);
  useEffect(() => {
    if (!lostFocus.current) return;
    lostFocus.current = false;
    (addButton.current ?? heading.current)?.focus();
  }, [items]);
  const onGone = () => {
    lostFocus.current = true;
    setOpen(null);
  };

  return (
    <section aria-labelledby="budget-lines">
      <h2 ref={heading} tabIndex={-1} id="budget-lines" className="mb-3 text-lg font-semibold">
        {t("budget.lines")}
      </h2>
      {isEmpty ? (
        <p className="max-w-[34rem] text-soft">{t("budget.empty")}</p>
      ) : (
        <button
          ref={addButton}
          type="button"
          aria-expanded={isNew}
          aria-controls={isNew ? formId : undefined}
          onClick={() => setOpen(isNew ? null : NEW)}
          className={buttonClass("secondary")}
        >
          <PlusIcon className="h-5 w-5" />
          {t("budget.add")}
        </button>
      )}
      <p role="status" className="sr-only">
        {added}
      </p>
      {isNew && (
        <div id={formId} className="max-w-[26rem] pt-5 pb-2">
          <BudgetForm
            action={actions.add}
            target={{ name: "tripId", value: tripId }}
            onSaved={(name) => {
              setAdded(t("budget.added", { name }));
              onGone();
            }}
            onCancel={
              isEmpty
                ? undefined
                : () => {
                    addButton.current?.focus();
                    setOpen(null);
                  }
            }
          />
        </div>
      )}
      {!isEmpty && (
        <>
          <p id={hintId} className="mt-5 text-[0.9375rem] text-soft">
            {t("budget.lines.hint")}
          </p>
          <table className="mt-1 w-full">
            <thead>
              <tr className="border-b-2 border-ink text-[0.9375rem] text-soft">
                <th scope="col" className="pb-1 text-left font-medium">{t("budget.field.name")}</th>
                <th scope="col" className="pb-1 pl-3 text-right font-medium">{t("budget.column.planned")}</th>
                <th scope="col" className="pb-1 pl-3 text-right font-medium">{t("budget.column.spent")}</th>
              </tr>
            </thead>
            {BUDGET_CATEGORIES.map((category) => {
              const own = items.filter((item) => item.category === category);
              return (
                own.length > 0 && (
                  <tbody key={category}>
                    <CategoryRow category={category} items={own} />
                    {own.map((item) => (
                      <Line
                        key={item.id}
                        item={item}
                        actions={actions}
                        hintId={hintId}
                        isOpen={open === item.id}
                        onOpen={(next) => setOpen(next ? item.id : null)}
                        onDeleted={onGone}
                      />
                    ))}
                  </tbody>
                )
              );
            })}
          </table>
        </>
      )}
    </section>
  );
}

/** The name of the category, with a sum for each currency that has more than one line to add up. */
function CategoryRow({ category, items }: { category: BudgetCategory; items: BudgetItemDTO[] }) {
  const t = useT();
  const locale = useLocale();
  const sums = CURRENCIES.filter((currency) => items.filter((item) => item.currency === currency).length > 1).map(
    (currency) => ({ currency, ...sumsOf(items, currency) }),
  );
  const column = (field: "planned" | "spent") =>
    sums.map((sum) => (
      <span key={sum.currency} className="block min-h-[1lh]">
        {sum[field] !== null && formatMoney(sum[field], sum.currency, locale)}
      </span>
    ));
  return (
    <tr>
      <th scope="rowgroup" className="pt-5 pb-1 text-left align-top font-semibold">
        {t(`budget.category.${category}`)}
      </th>
      <td className="pt-5 pb-1 pl-3 text-right align-top font-semibold whitespace-nowrap tabular-nums">{column("planned")}</td>
      <td className="pt-5 pb-1 pl-3 text-right align-top font-semibold whitespace-nowrap tabular-nums">{column("spent")}</td>
    </tr>
  );
}

function Line({
  item,
  actions,
  hintId,
  isOpen,
  onOpen,
  onDeleted,
}: {
  item: BudgetItemDTO;
  actions: BudgetLineActions;
  /** The sentence that says what a tap on the name does. */
  hintId: string;
  isOpen: boolean;
  onOpen: (open: boolean) => void;
  onDeleted: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const name = useRef<HTMLButtonElement>(null);
  const editorId = useId();
  const removeForm = useId();
  const remove = useSave(actions.remove, { onSaved: onDeleted });
  const close = () => {
    name.current?.focus();
    onOpen(false);
  };
  const money = (amount: number | null) => amount !== null && formatMoney(amount, item.currency, locale);
  return (
    <>
      <tr className="border-t border-rule">
        <th scope="row" className="text-left align-baseline font-normal">
          <button
            ref={name}
            type="button"
            aria-expanded={isOpen}
            aria-controls={isOpen ? editorId : undefined}
            aria-describedby={hintId}
            onClick={() => onOpen(!isOpen)}
            className="voice min-h-11 w-full cursor-pointer py-1.5 text-left text-lg leading-snug underline decoration-rule underline-offset-4 [overflow-wrap:anywhere] hover:decoration-ink"
          >
            {item.name}
          </button>
        </th>
        <td className={amountClass}>{money(item.planned)}</td>
        <td className={amountClass}>{money(item.spent)}</td>
      </tr>
      {isOpen && (
        <tr>
          <td colSpan={3} id={editorId} onKeyDown={(e) => e.key === "Escape" && close()}>
            <div className="max-w-[26rem] pt-3 pb-6">
              <BudgetForm action={actions.update} target={{ name: "id", value: item.id }} item={item} onSaved={close} onCancel={close}>
                {/* On the other side, away from "Save". It takes two taps to get here, so it does not ask again. */}
                <button type="submit" form={removeForm} className={buttonClass("quiet-danger", "ml-auto")} aria-disabled={remove.pending}>
                  {remove.pending ? t("common.deleting") : t("budget.delete")}
                </button>
              </BudgetForm>
              <form id={removeForm} {...remove.form}>
                <input type="hidden" name="id" value={item.id} />
                {remove.state.formError && (
                  <p role="alert" className="mt-3 font-medium text-danger">
                    {tryTranslate(t, remove.state.formError)}
                  </p>
                )}
              </form>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
