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
};

export type BudgetDTO = {
  /** In the order they were written down. */
  items: BudgetItemDTO[];
  /** What 100 yen cost the couple, in satang. Null: not set. */
  satangPer100Yen: number | null;
};

export const MAX_BUDGET_ITEMS = 200;
export const MAX_BUDGET_NAME = 80;
