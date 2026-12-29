// Adding up a budget. Pure, and in whole yen and satang, so every sum is exact.
import type { BudgetItemDTO, Currency } from "./types";

/** Null: no line has such an amount. That is not the same as 0. */
export type Sums = { planned: number | null; spent: number | null };
type Amounts = Pick<BudgetItemDTO, "currency" | "planned" | "spent">;

const add = (sum: number | null, amount: number | null) => (amount === null ? sum : (sum ?? 0) + amount);

export function sumsOf(items: Amounts[], currency: Currency): Sums {
  return items
    .filter((item) => item.currency === currency)
    .reduce<Sums>((sums, { planned, spent }) => ({ planned: add(sums.planned, planned), spent: add(sums.spent, spent) }), {
      planned: null,
      spent: null,
    });
}

/** What is left of everything planned; below zero: that much over. What nobody had planned counts as spent, because
 *  it is paid from the same purse. Null while nothing is planned: then there is no budget that could be left. */
export function leftOf({ planned, spent }: Sums): number | null {
  return planned === null ? null : planned - (spent ?? 0);
}

/** The whole trip in satang, with the couple's own rate.
 *
 *  Rounding: yen x rate is added up exactly, in hundredths of a satang, together with the baht. Only the finished
 *  sum is rounded, once, to the nearest satang (half a satang goes up). What is left is then the difference of
 *  the two sums as shown (leftOf), so that anybody can check it with a pencil. */
export function sumsInBaht(items: Amounts[], satangPer100Yen: number): Sums {
  const [yen, baht] = [sumsOf(items, "JPY"), sumsOf(items, "THB")];
  const convert = (inYen: number | null, inSatang: number | null) =>
    inYen === null && inSatang === null ? null : Math.round(((inYen ?? 0) * satangPer100Yen + (inSatang ?? 0) * 100) / 100);
  return { planned: convert(yen.planned, baht.planned), spent: convert(yen.spent, baht.spent) };
}
