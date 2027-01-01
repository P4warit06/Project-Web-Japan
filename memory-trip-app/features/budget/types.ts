import type { Person } from "@/features/auth/types";

// Money of the planner. Every amount is a whole number of the smallest unit: yen, or satang (1/100 baht).
export const CURRENCIES = ["JPY", "THB"] as const;
export type Currency = (typeof CURRENCIES)[number];

export const BUDGET_CATEGORIES = ["travel", "stay", "food", "fun", "shopping", "other"] as const;
export type BudgetCategory = (typeof BUDGET_CATEGORIES)[number];

export type BudgetItemDTO = {
  id: string;
  tripId: string;
  name: string;
  category: BudgetCategory;
  currency: Currency;
  planned: number | null;
  spent: number | null;
  /** Who pays, and for whom it is: a person of this book. Null: both, half each. */
  paidById: string | null;
  paidForId: string | null;
};

/** Money that one of the two has given back to the other. */
export type PaybackDTO = {
  id: string;
  /** Who gave it. The other person of the book got it. */
  fromId: string;
  currency: Currency;
  amount: number;
};

export type BudgetDTO = {
  /** In the order they were written down. */
  items: BudgetItemDTO[];
  /** Oldest first. */
  paybacks: PaybackDTO[];
  /** What 100 yen cost the couple, in satang. Null: not set. */
  satangPer100Yen: number | null;
  /** The one or two people of the book, the owner first. */
  people: Person[];
};

export const MAX_BUDGET_ITEMS = 200;
export const MAX_BUDGET_NAME = 80;
export const MAX_PAYBACKS = 100;

/** Why nothing was written, and how the page says it.
 *  noPerson: whoever is named is not in this book. newer: see `addPaybackFor`. */
export const BUDGET_PROBLEMS = {
  notFound: "errors.notFound",
  noPerson: "errors.personGone",
  full: "errors.budgetFull",
  paybacksFull: "errors.paybacksFull",
  newer: "errors.paybackNew",
} as const;
export type BudgetProblem = keyof typeof BUDGET_PROBLEMS;
