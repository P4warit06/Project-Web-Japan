import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { listBookings } from "@/features/bookings/service";
import { getTripHead } from "@/features/trips/service";
import { getT } from "@/lib/i18n/server";
import { BookingList } from "@/components/booking/booking-list";
import { ToAnchor } from "@/components/ui/to-anchor";
import { Binned } from "../../../../bin/binned";

type Props = { params: Promise<{ tripId: string }>; searchParams: Promise<{ binned?: string | string[] }> };

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("planner.bookings") };
}

export default async function BookingsPage({ params, searchParams }: Props) {
  const [{ tripId }, { binned }] = await Promise.all([params, searchParams]);
  const [{ t, locale }, trip, bookings] = await Promise.all([getT(), getTripHead(tripId), listBookings(tripId)]);
  if (!trip) notFound();
  return (
    <>
      <Binned id={binned} />
      <BookingList tripId={tripId} bookings={bookings} t={t} locale={locale} />
      <ToAnchor />
    </>
  );
}
