import { leftOf, sumsInBaht, sumsOf, type Sums } from "@/features/budget/sums";
import { CURRENCIES, type BudgetDTO, type Currency } from "@/features/budget/types";
import type { TFunction } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { formatMoney } from "@/components/format";

type Language = { t: TFunction; locale: Locale };

export const amountClass = "py-1.5 pl-3 text-right align-baseline whitespace-nowrap tabular-nums";

/** In words, not only by colour. */
function leftInWords(left: number, currency: Currency, { t, locale }: Language): string {
  if (left === 0) return t("budget.even");
  return t(left > 0 ? "budget.left" : "budget.over", { amount: formatMoney(Math.abs(left), currency, locale) });
}

/** Whose sums these are, what was planned and spent, and what that means. Each in a row of its own: with the words
 *  beside the amounts the table is too wide for a phone with large letters. */
function SumRows({ label, sums, currency, ...language }: { label: string; sums: Sums; currency: Currency } & Language) {
  const left = leftOf(sums);
  const money = (amount: number | null) => amount !== null && formatMoney(amount, currency, language.locale);
  return (
    <>
      <tr>
        <th scope="rowgroup" colSpan={2} className="pt-2 text-left font-semibold">
          {label}
        </th>
      </tr>
      <tr>
        <td className={amountClass} data-label={language.t("budget.column.planned")}>{money(sums.planned)}</td>
        <td className={amountClass} data-label={language.t("budget.column.spent")}>{money(sums.spent)}</td>
      </tr>
      {left !== null && (
        <tr>
          <td colSpan={2} className={`pb-2 text-right tabular-nums ${left < 0 ? "font-semibold text-danger" : "text-soft"}`}>
            {leftInWords(left, currency, language)}
          </td>
        </tr>
      )}
    </>
  );
}

/** The sums of each currency, and of both together once the couple has typed in their rate. */
export function BudgetSums({ budget: { items, satangPer100Yen }, ...language }: { budget: BudgetDTO } & Language) {
  const { t, locale } = language;
  const used = CURRENCIES.filter((currency) => items.some((item) => item.currency === currency));
  return (
    <table className="amounts w-full">
      <thead>
        <tr className="border-b-2 border-ink text-[0.9375rem] text-soft">
          <th scope="col" className="w-1/2 pb-1 text-right font-medium">{t("budget.column.planned")}</th>
          <th scope="col" className="pb-1 pl-3 text-right font-medium">{t("budget.column.spent")}</th>
        </tr>
      </thead>
      {used.map((currency) => (
        <tbody key={currency} className="border-b border-rule">
          <SumRows label={t(`budget.currency.${currency}`)} sums={sumsOf(items, currency)} currency={currency} {...language} />
        </tbody>
      ))}
      {satangPer100Yen !== null && used.includes("JPY") && (
        // Two lines below the last sum, as in an account book.
        <tbody className="border-b-[5px] border-double border-ink">
          <SumRows label={t("budget.total")} sums={sumsInBaht(items, satangPer100Yen)} currency="THB" {...language} />
          <tr>
            <td colSpan={2} className="pb-2 text-[0.9375rem] text-soft">
              {t("budget.total.rate", { baht: formatMoney(satangPer100Yen, "THB", locale) })}
            </td>
          </tr>
        </tbody>
      )}
    </table>
  );
}
