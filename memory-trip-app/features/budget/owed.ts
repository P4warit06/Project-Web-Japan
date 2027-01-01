// Who owes whom for a trip. Pure, and in whole yen and satang.
import type { Person } from "@/features/auth/types";
import type { BudgetDTO, BudgetItemDTO, Currency } from "./types";

/** `from` owes this to `to`. Always more than 0. */
export type Debt = { from: Person; to: Person; currency: Currency; amount: number };

export type Owed = {
  /** What is to be given back: yen and baht apart, or one sum in baht with the couple's own rate. None: nobody owes
   *  anything. */
  open: Debt[];
  /** If `open` is such a sum: the yen and the baht in it. */
  madeOf: Debt[];
  /** If `open` is only yen and there is a rate: the same in baht. */
  inBaht: Debt | null;
};

const sum = (amounts: number[]) => amounts.reduce((total, amount) => total + amount, 0);

/** To the nearest yen or satang. Exactly half of one is dropped, not rounded up: whoever gives back what the page
 *  says then owes nothing. Rounded up, ¥50.5 would be ¥51, and after that the other one would seem to owe ¥1. */
const rounded = (amount: number) => Math.sign(amount) * Math.ceil(Math.abs(amount) - 0.5);

/** Null if there is nothing to say: one person alone, or nobody has said who paid.
 *
 *  The lines are added up exactly, in halves, because "for both" means half each. Rounded is only that sum, and the
 *  one that puts yen and baht together. */
export function owedIn({ items, paybacks, people, satangPer100Yen }: BudgetDTO): Owed | null {
  const [first, second] = people;
  const isUsed = paybacks.length > 0 || items.some((item) => item.paidById !== null || item.paidForId !== null);
  if (!second || !isUsed) return null;

  /** What the second person owes the first. Below zero: the other way round. */
  const balance = (currency: Currency): number => {
    const isIn = (money: { currency: Currency }) => money.currency === currency;
    const halves = items.filter(isIn).map((item) => halvesOwed(item, first));
    const givenBack = paybacks.filter(isIn).map(({ fromId, amount }) => (fromId === first.id ? -amount : amount));
    return rounded(sum(halves) / 2) - sum(givenBack);
  };
  const debts = (amount: number, currency: Currency): Debt[] => {
    if (amount === 0) return [];
    const [from, to] = amount > 0 ? [second, first] : [first, second];
    return [{ from, to, currency, amount: Math.abs(amount) }];
  };

  const [yen, satang] = [balance("JPY"), balance("THB")];
  const apart = [...debts(yen, "JPY"), ...debts(satang, "THB")];
  if (satangPer100Yen === null || yen === 0) return { open: apart, madeOf: [], inBaht: null };
  const together = debts(rounded((yen * satangPer100Yen + satang * 100) / 100), "THB");
  return satang === 0 ? { open: apart, madeOf: [], inBaht: together[0] ?? null } : { open: together, madeOf: apart, inBaht: null };
}

/** Paid by both is half from each, and so is what was for both. Whoever has paid more than was theirs gets it back. */
function halvesOwed({ paidById, paidForId, spent }: BudgetItemDTO, first: Person): number {
  const partOfFirst = (who: string | null) => (who === null ? 1 : who === first.id ? 2 : 0);
  return (partOfFirst(paidById) - partOfFirst(paidForId)) * (spent ?? 0);
}
