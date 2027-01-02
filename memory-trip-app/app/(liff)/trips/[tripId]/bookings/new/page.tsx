import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createBookingAction } from "@/features/bookings/actions";
import { bookingsHref } from "@/features/bookings/urls";
import { tripSpan } from "@/features/plan/days";
import { getTripHead } from "@/features/trips/service";
import { getT } from "@/lib/i18n/server";
import { BookingForm } from "@/components/booking/booking-form";
import { PageHeader } from "@/components/ui/page-header";

type Props = { params: Promise<{ tripId: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("bookings.new") };
}

export default async function NewBookingPage({ params }: Props) {
  const { tripId } = await params;
  const [{ t }, trip] = await Promise.all([getT(), getTripHead(tripId)]);
  if (!trip) notFound();
  const all = bookingsHref(trip.id);
  return (
    <>
      <PageHeader title={t("bookings.new")} back={{ href: all, label: t("planner.bookings") }} />
      <BookingForm
        action={createBookingAction}
        tripId={trip.id}
        firstDay={tripSpan(trip)?.first}
        cancelHref={all}
        hint={`${t("bookings.ticketsLater")} ${t("bookings.tickets.hint")}`}
      />
    </>
  );
}
