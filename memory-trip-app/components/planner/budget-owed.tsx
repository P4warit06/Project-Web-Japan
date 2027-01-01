import type { Debt, Owed } from "@/features/budget/owed";
import type { BudgetDTO } from "@/features/budget/types";
import type { TFunction } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { formatMoney } from "@/components/format";
import { Paybacks, type PaybackActions } from "./paybacks";

/** Who owes whom, in words, and what has been given back already. */
export function BudgetOwed({
  tripId,
  budget,
  owed: { open, madeOf, inBaht },
  actions,
  t,
  locale,
}: {
  tripId: string;
  budget: BudgetDTO;
  owed: Owed;
  actions: PaybackActions;
  t: TFunction;
  locale: Locale;
}) {
  const inWords = ({ from, to, currency, amount }: Debt) =>
    t("budget.owes", { from: from.name, to: to.name, amount: formatMoney(amount, currency, locale) });
  return (
    <section aria-labelledby="budget-owed">
      <h2 id="budget-owed" className="mb-2 text-lg font-semibold">
        {t("budget.owed")}
      </h2>
      {(open.length > 0 ? open.map(inWords) : [t("budget.owes.nobody")]).map((sentence) => (
        <p key={sentence} className="text-xl leading-snug font-semibold tabular-nums [overflow-wrap:anywhere]">
          {sentence}
        </p>
      ))}
      {inBaht && (
        <p className="mt-1 text-[0.9375rem] text-soft">
          {t("budget.owes.inBaht", { amount: formatMoney(inBaht.amount, inBaht.currency, locale) })}
        </p>
      )}
      {madeOf.length > 0 && (
        <div className="mt-2 text-[0.9375rem] text-soft">
          <p>{t("budget.owes.madeOf")}</p>
          <ul className="tabular-nums [overflow-wrap:anywhere]">
            {madeOf.map((part) => (
              <li key={part.currency}>{inWords(part)}</li>
            ))}
          </ul>
        </div>
      )}
      <Paybacks
        tripId={tripId}
        paybacks={budget.paybacks}
        people={budget.people}
        debts={inBaht ? [...open, inBaht] : open}
        actions={actions}
      />
    </section>
  );
}
