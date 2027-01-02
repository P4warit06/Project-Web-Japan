import { bookingHref, bookingsHref } from "@/features/bookings/urls";
import { tripSpan } from "@/features/plan/days";
import { BookingForm } from "@/components/booking/booking-form";
import { BookingList } from "@/components/booking/booking-list";
import { PlannerFrame } from "@/components/planner/planner-frame";
import { ConfirmDelete } from "@/components/ui/confirm-delete";
import { PageHeader } from "@/components/ui/page-header";
import { createBookingAction, deleteBookingAction, updateBookingAction } from "../actions";
import { getTrip, listBookings } from "../data";
import { demoText } from "../strings";
import { NotFound, useTitle, useView } from "../view";
import { Binned } from "./bin";

export function BookingsPage({ tripId }: { tripId: string }) {
  const { t, locale, s } = useView();
  useTitle(t("planner.bookings"));
  const trip = getTrip(s, tripId);
  if (!trip) return <NotFound />;
  const bookings = listBookings(s, tripId);
  return (
    <PlannerFrame trip={trip} t={t}>
      <Binned />
      <BookingList tripId={tripId} bookings={bookings} t={t} locale={locale} canAddTickets={false} />
      {bookings.length > 0 && <p className="note">{demoText[locale].noTickets}</p>}
    </PlannerFrame>
  );
}

export function NewBookingPage({ tripId }: { tripId: string }) {
  const { t, locale, s } = useView();
  useTitle(t("bookings.new"));
  const trip = getTrip(s, tripId);
  if (!trip) return <NotFound />;
  const all = bookingsHref(tripId);
  return (
    <>
      <PageHeader title={t("bookings.new")} back={{ href: all, label: t("planner.bookings") }} />
      <BookingForm
        action={createBookingAction}
        tripId={tripId}
        firstDay={tripSpan(trip)?.first}
        cancelHref={all}
        hint={demoText[locale].noTickets}
      />
    </>
  );
}

export function EditBookingPage({ tripId, bookingId }: { tripId: string; bookingId: string }) {
  const { t, s } = useView();
  useTitle(t("bookings.edit"));
  const booking = listBookings(s, tripId).find(({ id }) => id === bookingId);
  if (!booking) return <NotFound />;
  const back = bookingHref(tripId, bookingId);
  return (
    <>
      <PageHeader title={t("bookings.edit")} back={{ href: back, label: t("planner.bookings") }} />
      <BookingForm action={updateBookingAction} tripId={tripId} booking={booking} cancelHref={back} />
      <div className="mt-10 border-t border-rule pt-6">
        <ConfirmDelete
          action={deleteBookingAction}
          id={booking.id}
          triggerLabel={t("bookings.delete")}
          title={t("bookings.delete.title")}
          body={t("bookings.delete.body", { title: booking.title })}
          confirmLabel={t("bookings.delete.confirm")}
          pendingLabel={t("common.deleting")}
          cancelLabel={t("common.cancel")}
        />
      </div>
    </>
  );
}
