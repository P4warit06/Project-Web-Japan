import type { Metadata } from "next";
import { idInAddress } from "@/features/common/form";
import { createMemoryAction } from "@/features/memories/actions";
import { tripForMemory } from "@/features/dashboard/days";
import { listTripChoices } from "@/features/trips/service";
import { getT } from "@/lib/i18n/server";
import { getToday } from "@/lib/today";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { MemoryForm } from "@/components/memory/memory-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("memories.new") };
}

export default async function NewMemoryPage({
  searchParams,
}: {
  searchParams: Promise<{ trip?: string | string[] }>;
}) {
  const { trip: rawTrip } = await searchParams;
  const preselected = idInAddress(rawTrip);
  const [{ t }, trips, today] = await Promise.all([getT(), listTripChoices(preselected), getToday()]);
  const tripId = (trips.find(({ id }) => id === preselected) ?? tripForMemory(trips, today))?.id;
  if (!tripId) {
    return (
      <>
        <PageHeader title={t("memories.new")} back={{ href: "/memories", label: t("nav.memories") }} />
        <EmptyState
          title={t("memories.needTrip.title")}
          body={t("memories.needTrip.body")}
          action={{ href: "/trips/new", label: t("trips.new") }}
        />
      </>
    );
  }

  return (
    <>
      <PageHeader title={t("memories.new")} back={{ href: "/memories", label: t("nav.memories") }} />
      <MemoryForm
        action={createMemoryAction}
        tripId={tripId}
        tripOptions={trips.map(({ id, title }) => ({ value: id, label: title }))}
        cancelHref={`/trips/${tripId}`}
      />
    </>
  );
}
