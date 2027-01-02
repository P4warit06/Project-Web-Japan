import { notFound } from "next/navigation";
import { getTripHead } from "@/features/trips/service";
import { getT } from "@/lib/i18n/server";
import { PlannerFrame } from "@/components/planner/planner-frame";
import { RefreshOnReturn } from "@/components/ui/refresh-on-return";

type Props = { children: React.ReactNode; params: Promise<{ tripId: string }> };

/** Only the frame. It does not run again when somebody moves between the planner pages, so each of them has to
 *  look up the trip itself (`getTripHead`, asked once per request). */
export default async function PlannerLayout({ children, params }: Props) {
  const { tripId } = await params;
  const [{ t }, trip] = await Promise.all([getT(), getTripHead(tripId)]);
  if (!trip) notFound();
  return (
    <PlannerFrame trip={trip} t={t}>
      {children}
      <RefreshOnReturn />
    </PlannerFrame>
  );
}
