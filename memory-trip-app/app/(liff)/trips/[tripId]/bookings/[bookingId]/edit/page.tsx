import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { deleteBookingAction, deleteTicketAction, updateBookingAction } from "@/features/bookings/actions";
import { getBooking } from "@/features/bookings/service";
import { bookingHref } from "@/features/bookings/urls";
import { getT } from "@/lib/i18n/server";
import { BookingForm } from "@/components/booking/booking-form";
import { TicketEditor } from "@/components/booking/ticket-editor";
import { ConfirmDelete } from "@/components/ui/confirm-delete";
import { PageHeader } from "@/components/ui/page-header";

type Props = { params: Promise<{ tripId: string; bookingId: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("bookings.edit") };
}

export default async function EditBookingPage({ params }: Props) {
  const { tripId, bookingId } = await params;
  const [{ t }, booking] = await Promise.all([getT(), getBooking(bookingId)]);
  if (booking?.tripId !== tripId) notFound();
  const back = bookingHref(tripId, booking.id);
  return (
    <>
      <PageHeader title={t("bookings.edit")} back={{ href: back, label: t("planner.bookings") }} />
      <BookingForm action={updateBookingAction} tripId={tripId} booking={booking} cancelHref={back} />
      <section aria-labelledby="tickets" className="mt-10 border-t border-rule pt-6">
        <h2 id="tickets" className="mb-4 text-lg font-semibold">
          {t("bookings.tickets")}
        </h2>
        <TicketEditor booking={booking} remove={deleteTicketAction} />
      </section>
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
