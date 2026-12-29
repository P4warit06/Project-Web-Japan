import type { BudgetDTO } from "@/features/budget/types";
import type { TFunction } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { BudgetLines, type BudgetLineActions } from "./budget-lines";
import { BudgetRate } from "./budget-rate";
import { BudgetSums } from "./budget-sums";
import type { SaveAction } from "@/components/ui/use-save";

export type BudgetActions = BudgetLineActions & { setRate: SaveAction };

/** The budget of a trip: the sums first, because they are looked at most, then line by line. */
export function BudgetView({
  tripId,
  budget,
  actions: { setRate, ...lineActions },
  t,
  locale,
}: {
  tripId: string;
  budget: BudgetDTO;
  actions: BudgetActions;
  t: TFunction;
  locale: Locale;
}) {
  const { items, satangPer100Yen } = budget;
  return (
    <div className="amounts-box flex flex-col gap-10">
      {items.length > 0 && (
        <section aria-labelledby="budget-sums">
          <h2 id="budget-sums" className="mb-1 text-lg font-semibold">
            {t("budget.sums")}
          </h2>
          <BudgetSums budget={budget} t={t} locale={locale} />
          {items.some((item) => item.currency === "JPY") && (
            <BudgetRate tripId={tripId} satangPer100Yen={satangPer100Yen} action={setRate} />
          )}
        </section>
      )}
      <BudgetLines tripId={tripId} items={items} actions={lineActions} />
    </div>
  );
}
