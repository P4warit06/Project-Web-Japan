"use client";

import { useMemo } from "react";
import { useT } from "@/components/i18n/locale-provider";
import { Uploader } from "@/components/media/uploader";

/** For pictures of tickets. They belong to one booking and are no photos of the trip. */
export function TicketUploader({
  bookingId,
  isFull,
  about,
  hint,
}: {
  bookingId: string;
  /** It has all the pictures it can have. */
  isFull: boolean;
  /** The name of the booking, where the page shows several of them. */
  about?: string;
  hint?: string;
}) {
  const t = useT();
  const fields = useMemo(() => ({ bookingId }), [bookingId]);
  return (
    <Uploader
      kind="ticket"
      fields={fields}
      label={t("bookings.tickets.add")}
      about={about}
      hint={isFull ? undefined : hint}
      added={(count) => t(count === 1 ? "bookings.tickets.added.one" : "bookings.tickets.added.other", { count })}
      unusable="errors.ticketFile"
      isFull={isFull}
    />
  );
}
