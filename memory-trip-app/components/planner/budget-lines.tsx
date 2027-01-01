"use client";

import { useId, useRef, useState } from "react";
import type { Person } from "@/features/auth/types";
import { sumsOf } from "@/features/budget/sums";
import { BUDGET_CATEGORIES, CURRENCIES, type BudgetCategory, type BudgetItemDTO } from "@/features/budget/types";
import { formatMoney, whoPaid } from "@/components/format";
import { useLocale, useT } from "@/components/i18n/locale-provider";
import { buttonClass } from "@/components/ui/button";
import { PlusIcon } from "@/components/ui/icons";
import { BudgetForm } from "./budget-form";
import { amountClass } from "./budget-sums";
import { DeleteLine } from "./delete-line";
import { useOpenForm } from "@/components/ui/use-open-form";
import { useRefocus, type SaveAction } from "@/components/ui/use-save";

const NEW = "new"; // no line has this id
export type BudgetLineActions = { add: SaveAction; update: SaveAction; remove: SaveAction };

/** The lines, sorted into their categories, and the form for one of them at a time. */
export function BudgetLines({
  tripId,
  items,
  people,
  actions,
}: {
  tripId: string;
  items: BudgetItemDTO[];
  people: Person[];
  actions: BudgetLineActions;
}) {
  const t = useT();
  const { list, open, unsaved, show, switchTo } = useOpenForm<string>();
  /** What has just happened, for people who cannot see it. */
  const [said, setSaid] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const formId = useId();
  const hintId = useId();
  const isEmpty = items.length === 0;
  const isNew = isEmpty || open === NEW;

  const refocus = useRefocus(addButton, heading);
  const onGone = (what: string) => {
    setSaid(what);
    show(null);
    refocus();
  };

  return (
    <section ref={list} aria-labelledby="budget-lines">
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
          onClick={() => switchTo(isNew ? null : NEW)}
          className={buttonClass("secondary")}
        >
          <PlusIcon className="h-5 w-5" />
          {t("budget.add")}
        </button>
      )}
      <p role="status" className="sr-only">
        {said}
      </p>
      {isNew && (
        <div id={formId} className="max-w-[26rem] pt-5 pb-2">
          <BudgetForm
            action={actions.add}
            target={{ name: "tripId", value: tripId }}
            people={people}
            unsaved={unsaved}
            onSaved={(name) => onGone(t("budget.added", { name }))}
            onCancel={
              isEmpty
                ? undefined
                : () => {
                    addButton.current?.focus();
                    show(null);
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
          <table className="amounts mt-1 w-full">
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
                        people={people}
                        actions={actions}
                        hintId={hintId}
                        isOpen={open === item.id}
                        unsaved={unsaved}
                        onOpen={(next) => switchTo(next ? item.id : null)}
                        onClose={() => show(null)}
                        onSaved={(name) => setSaid(t("budget.saved", { name }))}
                        onDeleted={() => onGone(t("budget.deleted", { name: item.name }))}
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
  const column = (field: "planned" | "spent") => (
    <td className="pt-5 pb-1 pl-3 text-right align-top font-semibold whitespace-nowrap tabular-nums" data-label={t(`budget.column.${field}`)}>
      {sums.length > 0 && (
        <span>
          {sums.map((sum) => (
            <span key={sum.currency} className="block min-h-[1lh]">
              {sum[field] !== null && formatMoney(sum[field], sum.currency, locale)}
            </span>
          ))}
        </span>
      )}
    </td>
  );
  return (
    <tr>
      <th scope="rowgroup" className="pt-5 pb-1 text-left align-top font-semibold">
        {t(`budget.category.${category}`)}
      </th>
      {column("planned")}
      {column("spent")}
    </tr>
  );
}

function Line({
  item,
  people,
  actions,
  hintId,
  isOpen,
  unsaved,
  onOpen,
  onClose,
  onSaved,
  onDeleted,
}: {
  item: BudgetItemDTO;
  people: Person[];
  actions: BudgetLineActions;
  /** The sentence that says what a tap on the name does. */
  hintId: string;
  isOpen: boolean;
  unsaved: boolean;
  onOpen: (open: boolean) => void;
  onClose: () => void;
  onSaved: (name: string) => void;
  onDeleted: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const name = useRef<HTMLButtonElement>(null);
  const editorId = useId();
  const close = () => {
    name.current?.focus();
    onClose();
  };
  const money = (amount: number | null) => amount !== null && formatMoney(amount, item.currency, locale);
  const personWith = (id: string | null) => people.find((person) => person.id === id);
  const who = whoPaid(t, { by: personWith(item.paidById), paidFor: personWith(item.paidForId), spent: item.spent });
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
            className="group min-h-11 w-full cursor-pointer py-1.5 text-left [overflow-wrap:anywhere]"
          >
            <span className="voice text-lg leading-snug underline decoration-rule underline-offset-4 group-hover:decoration-ink">
              {item.name}
            </span>
            {who && <span className="block pt-0.5 text-[0.9375rem] leading-snug text-soft">{who}</span>}
          </button>
        </th>
        <td className={amountClass} data-label={t("budget.column.planned")}>{money(item.planned)}</td>
        <td className={amountClass} data-label={t("budget.column.spent")}>{money(item.spent)}</td>
      </tr>
      {isOpen && (
        <tr>
          <td colSpan={3} id={editorId} onKeyDown={(e) => e.key === "Escape" && close()}>
            <div className="max-w-[26rem] pt-3 pb-6">
              <BudgetForm
                action={actions.update}
                target={{ name: "id", value: item.id }}
                item={item}
                people={people}
                unsaved={unsaved}
                onSaved={(newName) => {
                  onSaved(newName);
                  close();
                }}
                onCancel={close}
              />
              <DeleteLine id={item.id} action={actions.remove} onDeleted={onDeleted} />
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
