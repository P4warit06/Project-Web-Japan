import { PlanDays } from "@/components/planner/plan-days";
import { PlannerFrame } from "@/components/planner/planner-frame";
import { todayIn } from "@/lib/time-zone";
import { createPlanItemAction, deletePlanItemAction, updatePlanItemAction } from "../actions";
import { getTrip, listBookings, listPlan, listWishes } from "../data";
import { NotFound, useTitle, useView } from "../view";

const actions = { create: createPlanItemAction, update: updatePlanItemAction, remove: deletePlanItemAction };

export function PlanPage({ tripId }: { tripId: string }) {
  const { t, locale, s } = useView();
  useTitle(t("planner.days"));
  const trip = getTrip(s, tripId);
  if (!trip) return <NotFound />;
  return (
    <PlannerFrame trip={trip} t={t}>
      <PlanDays
        trip={trip}
        items={listPlan(s, tripId)}
        bookings={listBookings(s, tripId)}
        places={trip.places}
        wishes={listWishes(s).toSorted((a, b) => a.name.localeCompare(b.name))}
        today={todayIn(Intl.DateTimeFormat().resolvedOptions().timeZone)}
        t={t}
        locale={locale}
        actions={actions}
      />
    </PlannerFrame>
  );
}
