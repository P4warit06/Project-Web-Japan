import type { TFunction } from "@/lib/i18n";
import { PageHeader } from "@/components/ui/page-header";
import { PageTabs } from "@/components/ui/page-tabs";

/** The head of the planner pages: back to the trip, the title, and the way to the others. */
export function PlannerFrame({
  trip,
  t,
  children,
}: {
  trip: { id: string; title: string };
  t: TFunction;
  children: React.ReactNode;
}) {
  const base = `/trips/${trip.id}`;
  return (
    <>
      <PageHeader title={t("planner.title")} back={{ href: base, label: trip.title }}>
        <PageTabs
          label={t("planner.title")}
          tabs={[
            { href: `${base}/plan`, label: t("planner.days") },
            { href: `${base}/bookings`, label: t("planner.bookings") },
            { href: `${base}/packing`, label: t("planner.packing") },
            { href: `${base}/budget`, label: t("planner.budget") },
          ]}
        />
      </PageHeader>
      {children}
    </>
  );
}
