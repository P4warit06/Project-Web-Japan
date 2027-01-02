"use client";

import { useRef, useState } from "react";
import { MAX_TICKETS, type BookingDTO } from "@/features/bookings/types";
import { useT } from "@/components/i18n/locale-provider";
import { ConfirmSheet } from "@/components/ui/confirm-sheet";
import { useRefocus, useSave, type SaveAction } from "@/components/ui/use-save";
import { TicketUploader } from "./ticket-uploader";
import { Tickets } from "./tickets";

/** The pictures of a booking on the page where it is changed: each can be deleted, and more added. */
export function TicketEditor({ booking: { id, title, tickets }, remove }: { booking: BookingDTO; remove: SaveAction }) {
  const t = useT();
  const [asked, setAsked] = useState<string | null>(null);
  const [isDeleted, setIsDeleted] = useState(false);
  const note = useRef<HTMLParagraphElement>(null);
  const refocus = useRefocus(note);
  const saving = useSave(remove, {
    onSaved: () => {
      setAsked(null);
      setIsDeleted(true);
      refocus();
    },
  });
  const isFull = tickets.length >= MAX_TICKETS;
  return (
    <div className="flex flex-col gap-4">
      {tickets.length > 0 && (
        <Tickets
          title={title}
          tickets={tickets}
          below={(ticket, name) => (
            <button
              type="button"
              aria-label={`${t("bookings.ticket.delete")}: ${name}`}
              className="inline-flex min-h-11 items-center text-[0.9375rem] text-accent underline underline-offset-2"
              onClick={() => setAsked(ticket.id)}
            >
              {t("bookings.ticket.delete")}
            </button>
          )}
        />
      )}
      {isDeleted && (
        <p ref={note} tabIndex={-1}>
          {t("bookings.ticket.deleted")}
        </p>
      )}
      {isFull && <p className="text-soft">{t("bookings.tickets.full")}</p>}
      <TicketUploader bookingId={id} isFull={isFull} hint={t("bookings.tickets.hint")} />
      <ConfirmSheet
        open={asked !== null}
        onClose={() => setAsked(null)}
        title={t("bookings.ticket.delete.title")}
        confirmLabel={t("bookings.ticket.delete.confirm")}
        saving={saving}
        fields={<input type="hidden" name="id" value={asked ?? ""} />}
      >
        <p>{t("bookings.ticket.delete.body")}</p>
      </ConfirmSheet>
    </div>
  );
}
