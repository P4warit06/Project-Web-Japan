import type { TFunction } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { MAX_BOOKINGS, MAX_TICKETS, type BookingDTO } from "@/features/bookings/types";
import { editBookingHref, newBookingHref } from "@/features/bookings/urls";
import { bookingEnds, bookingKind, formatDay, lineStyle } from "@/components/format";
import { MapLink, PlaceText } from "@/components/place/place-parts";
import { LinkButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PlusIcon } from "@/components/ui/icons";
import { LineHead } from "@/components/ui/line-head";
import { TicketUploader } from "./ticket-uploader";
import { Tickets } from "./tickets";

/** All bookings of a trip, one after the other like tickets on a strip: between two of them it is perforated. */
export function BookingList({
  tripId,
  bookings,
  t,
  locale,
  canAddTickets = true,
}: {
  tripId: string;
  bookings: BookingDTO[];
  t: TFunction;
  locale: Locale;
  /** False in the demo. */
  canAddTickets?: boolean;
}) {
  const add = { href: newBookingHref(tripId), label: t("bookings.new") };
  if (bookings.length === 0) return <EmptyState title={t("bookings.empty.title")} body={t("bookings.empty.body")} action={add} />;
  return (
    <div style={lineStyle(tripId)}>
      {bookings.length < MAX_BOOKINGS ? (
        <LinkButton href={add.href} variant="secondary">
          <PlusIcon className="h-5 w-5" />
          {add.label}
        </LinkButton>
      ) : (
        <p className="note">{t("bookings.full")}</p>
      )}
      <ol className="mt-2 divide-y divide-dashed divide-soft">
        {bookings.map((booking) => (
          // The plan leads here, to one of them.
          <li key={booking.id} id={booking.id} tabIndex={-1} className="py-6">
            <Booking booking={booking} t={t} locale={locale} canAddTickets={canAddTickets} />
          </li>
        ))}
      </ol>
    </div>
  );
}

function Booking({ booking, t, locale, canAddTickets }: { booking: BookingDTO; t: TFunction; locale: Locale; canAddTickets: boolean }) {
  const { id, tripId, kind, title, number, address, note, tickets } = booking;
  // "Bangkok to Osaka" is no place on a map. The name of a hotel finds it better than its address alone.
  const isOnTheWay = kind === "flight" || kind === "train";
  return (
    <>
      <LineHead name={title} editHref={editBookingHref(tripId, id)} headingLevel={2} t={t}>
        <p className="text-[0.9375rem] text-soft">{bookingKind(t, kind)}</p>
      </LineHead>
      <div className="mt-4 flex flex-wrap gap-x-8 gap-y-4">
        <ol className="rail flex-[1_1_14rem]">
          {bookingEnds(t, booking).map(({ label, day, time }) => (
            <li key={label} className="stop !pb-3 last:!pb-0">
              <span className="block text-[0.9375rem] leading-7 text-soft">{label}</span>
              <span className="tabular-nums">
                {formatDay(day, locale, true)} {time && <strong className="ml-1 font-semibold">{time}</strong>}
              </span>
            </li>
          ))}
        </ol>
        {(number || address || note) && (
          <div className="min-w-0 flex-[1_1_14rem]">
            {number && (
              <p className="mb-2">
                <span className="block text-[0.9375rem] leading-7 text-soft">{t("bookings.field.number")}</span>
                <span className="text-2xl leading-snug font-semibold tracking-wide tabular-nums select-all [overflow-wrap:anywhere]">{number}</span>
              </p>
            )}
            <PlaceText place={booking} />
            {address && <MapLink place={{ name: isOnTheWay ? "" : title, address, latitude: null, longitude: null }} t={t} />}
          </div>
        )}
      </div>
      {tickets.length > 0 && (
        <div className="mt-4">
          <Tickets title={title} tickets={tickets} />
        </div>
      )}
      {canAddTickets && (
        <div className="mt-2">
          <TicketUploader bookingId={id} isFull={tickets.length >= MAX_TICKETS} about={title} />
        </div>
      )}
    </>
  );
}
