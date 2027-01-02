import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { listBookings } from "@/features/bookings/service";
import { createPlanItemAction, deletePlanItemAction, updatePlanItemAction } from "@/features/plan/actions";
import { getPlan } from "@/features/plan/service";
import { getTripHead } from "@/features/trips/service";
import { listWishNames } from "@/features/wishes/service";
import { getT } from "@/lib/i18n/server";
import { getToday } from "@/lib/today";
import { PlanDays } from "@/components/planner/plan-days";
import { ToAnchor } from "@/components/ui/to-anchor";

type Props = {
  params: Promise<{ tripId: string }>;
  searchParams: Promise<{ add?: string | string[]; edit?: string | string[] }>;
};

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("planner.days") };
}

const single = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);

export default async function PlanPage({ params, searchParams }: Props) {
  const [{ tripId }, { add, edit }] = await Promise.all([params, searchParams]);
  const [{ t, locale }, trip, plan, bookings, wishes, today] = await Promise.all([
    getT(),
    getTripHead(tripId),
    getPlan(tripId),
    listBookings(tripId),
    listWishNames(),
    getToday(),
  ]);
  if (!trip || !plan) notFound();
  return (
    <>
      <PlanDays
        trip={trip}
        items={plan.items}
        bookings={bookings}
        places={plan.places}
        wishes={wishes}
        today={today}
        t={t}
        locale={locale}
        actions={{ create: createPlanItemAction, update: updatePlanItemAction, remove: deletePlanItemAction }}
        adding={single(add)}
        editing={single(edit)}
      />
      <ToAnchor />
    </>
  );
}
