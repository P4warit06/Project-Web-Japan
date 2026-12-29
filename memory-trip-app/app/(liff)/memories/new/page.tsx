import type { Metadata } from "next";
import { idInAddress } from "@/features/common/form";
import { createMemoryAction } from "@/features/memories/actions";
import { tripForMemory } from "@/features/dashboard/days";
import { getTrip, listTrips } from "@/features/trips/service";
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
  const [{ t }, page, today] = await Promise.all([getT(), listTrips(), getToday()]);

  const options = page.items.map((trip) => ({ value: trip.id, label: trip.title }));
  // The preselected trip may sit beyond the first page of trips: add it explicitly.
  if (preselected && !options.some((o) => o.value === preselected)) {
    const extra = await getTrip(preselected);
    if (extra) options.unshift({ value: extra.id, label: extra.title });
  }

  const tripId = options.some((o) => o.value === preselected) ? preselected : tripForMemory(page.items, today)?.id;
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
        tripOptions={options}
        cancelHref={`/trips/${tripId}`}
      />
    </>
  );
}
