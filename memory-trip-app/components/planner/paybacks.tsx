"use client";

import { useRef, useState } from "react";
import type { Person } from "@/features/auth/types";
import { amountToText, parseAmount } from "@/features/budget/money";
import type { Debt } from "@/features/budget/owed";
import { CURRENCIES, type Currency, type PaybackDTO } from "@/features/budget/types";
import { formatMoney } from "@/components/format";
import { useLocale, useT } from "@/components/i18n/locale-provider";
import { buttonClass } from "@/components/ui/button";
import { ChipField, FormFrame, TextField, useFieldError } from "@/components/ui/fields";
import { useRefocus, useSave, type SaveAction } from "@/components/ui/use-save";
import { ConfirmDeleteLine } from "./delete-line";

export type PaybackActions = { addPayback: SaveAction; removePayback: SaveAction };

type Props = {
  tripId: string;
  paybacks: PaybackDTO[];
  people: Person[];
  /** What is owed now, at most one for each currency: the form is filled in with it. */
  debts: Debt[];
};

/** The money that was given back, and the form to write down more of it. */
export function Paybacks({ actions, ...props }: Props & { actions: PaybackActions }) {
  const { paybacks, people } = props;
  const t = useT();
  const locale = useLocale();
  /** What has just happened, for people who cannot see it. */
  const [said, setSaid] = useState("");
  const opener = useRef<HTMLElement>(null);
  const toOpener = useRefocus(opener);
  const inWords = ({ fromId, currency, amount }: Omit<PaybackDTO, "id">) => {
    const nameOf = (isGiver: boolean) => people.find((person) => (person.id === fromId) === isGiver)?.name ?? "";
    return t("budget.payback.gave", { from: nameOf(true), to: nameOf(false), amount: formatMoney(amount, currency, locale) });
  };
  return (
    <>
      {paybacks.length > 0 && (
        <ul className="mt-4 border-b border-rule">
          {paybacks.map((payback) => (
            <li key={payback.id} className="border-t border-rule">
              <details>
                <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 py-1.5">
                  <span className="min-w-0 tabular-nums [overflow-wrap:anywhere]">{inWords(payback)}</span>
                  <span className="shrink-0 text-[0.9375rem] font-medium text-danger">{t("common.delete")}</span>
                </summary>
                <ConfirmDeleteLine
                  id={payback.id}
                  action={actions.removePayback}
                  onDeleted={() => {
                    setSaid(t("budget.deleted", { name: inWords(payback) }));
                    toOpener();
                  }}
                />
              </details>
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="sr-only">
        {said}
      </p>
      <PaybackForm
        {...props}
        opener={opener}
        action={actions.addPayback}
        onSaved={(payback) => setSaid(t("budget.saved", { name: inWords(payback) }))}
      />
    </>
  );
}

/** Folded away: it is needed once in a while. */
function PaybackForm({
  tripId,
  paybacks,
  people,
  debts,
  opener,
  action,
  onSaved,
}: Props & {
  opener: React.RefObject<HTMLElement | null>;
  action: SaveAction;
  onSaved: (payback: Omit<PaybackDTO, "id">) => void;
}) {
  const t = useT();
  const box = useRef<HTMLDetailsElement>(null);
  const { state, pending, form } = useSave(action, {
    onSaved: (sent) => {
      const [fromId, currency, text] = ["fromId", "currency", "amount"].map((name) => String(sent.get(name)));
      const read = parseAmount(text, currency as Currency);
      if ("amount" in read) onSaved({ fromId, currency: currency as Currency, amount: read.amount });
      setTyped({});
      opener.current?.focus();
      box.current?.removeAttribute("open");
    },
  });
  const err = useFieldError(state);
  /** Only what somebody has chosen or typed here. That stays; the rest is a suggestion and follows what is owed. So
   *  12,500 yen never become as many baht. */
  const [typed, setTyped] = useState<Record<string, string | undefined>>(state.values ?? {});
  const currency = typed.currency ?? debts[0]?.currency ?? CURRENCIES[0];
  const debt = debts.find((one) => one.currency === currency);
  const fromId = typed.fromId ?? (debt ?? debts[0])?.from.id;
  return (
    <details ref={box} className="mt-2">
      <summary ref={opener} className="inline-flex min-h-11 cursor-pointer items-center text-accent underline underline-offset-2">
        {t("budget.payback.open")}
      </summary>
      <div className="max-w-[26rem] pt-2 pb-4">
        <FormFrame {...form} state={state}>
          <input type="hidden" name="tripId" value={tripId} />
          <input type="hidden" name="last" value={paybacks.at(-1)?.id ?? ""} />
          <ChipField
            name="fromId"
            label={t("budget.payback.from")}
            options={people.map(({ id, name }) => ({ value: id, label: name }))}
            value={fromId}
            onPick={(id) => setTyped({ ...typed, fromId: id })}
            error={err("fromId")}
          />
          <ChipField
            name="currency"
            label={t("budget.field.currency")}
            options={CURRENCIES.map((value) => ({ value, label: t(`budget.currency.${value}`) }))}
            value={currency}
            onPick={(value) => setTyped({ ...typed, currency: value })}
          />
          <TextField
            name="amount"
            label={t("budget.payback.amount")}
            inputMode="decimal"
            autoComplete="off"
            value={typed.amount ?? (debt ? amountToText(debt.amount, debt.currency) : "")}
            // An amount is typed for the person and the currency that stand next to it.
            onChange={(e) => setTyped({ fromId, currency, amount: e.target.value })}
            error={err("amount")}
          />
          <button type="submit" className={buttonClass("secondary", "self-start")} aria-disabled={pending}>
            {pending ? t("common.saving") : t("budget.save")}
          </button>
        </FormFrame>
      </div>
    </details>
  );
}
