import { BudgetView } from "@/components/planner/budget-view";
import { PlannerFrame } from "@/components/planner/planner-frame";
import {
  addBudgetItemAction,
  addPaybackAction,
  deleteBudgetItemAction,
  deletePaybackAction,
  setRateAction,
  updateBudgetItemAction,
} from "../actions";
import { getBudget, getTrip } from "../data";
import { NotFound, useTitle, useView } from "../view";

export function BudgetPage({ tripId }: { tripId: string }) {
  const { t, locale, s } = useView();
  useTitle(t("planner.budget"));
  const [trip, budget] = [getTrip(s, tripId), getBudget(s, tripId)];
  if (!trip || !budget) return <NotFound />;
  return (
    <PlannerFrame trip={trip} t={t}>
      <BudgetView
        tripId={tripId}
        budget={budget}
        actions={{
          add: addBudgetItemAction,
          update: updateBudgetItemAction,
          remove: deleteBudgetItemAction,
          setRate: setRateAction,
          addPayback: addPaybackAction,
          removePayback: deletePaybackAction,
        }}
        t={t}
        locale={locale}
      />
    </PlannerFrame>
  );
}
