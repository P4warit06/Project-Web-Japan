"use client";

import { useEffect, useRef, useState } from "react";
import type { TicketDTO } from "@/features/bookings/types";
import { useT } from "@/components/i18n/locale-provider";
import { Photo } from "@/components/media/photo";
import { buttonClass } from "@/components/ui/button";

/** The pictures of a booking in small. A tap shows one of them large, ready for a scanner. Until the code of this page
 *  has loaded, the browser simply opens the picture. */
export function Tickets({
  title,
  tickets,
  below,
}: {
  /** Of the booking. */
  title: string;
  tickets: TicketDTO[];
  /** What can be done with a picture. `name`: how a screen reader calls it. */
  below?: (ticket: TicketDTO, name: string) => React.ReactNode;
}) {
  const t = useT();
  const [open, setOpen] = useState<{ ticket: TicketDTO; name: string } | null>(null);
  return (
    <>
      <ul className="flex flex-wrap gap-x-4 gap-y-3">
        {tickets.map((ticket, i) => {
          const name = t("bookings.ticket.alt", { title, n: i + 1 });
          return (
            <li key={ticket.id}>
              <a
                href={ticket.fullUrl}
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey) return; // a new tab is the browser's business
                  event.preventDefault();
                  setOpen({ ticket, name });
                }}
                className="print block w-24"
              >
                <span className="print-frame block aspect-square">
                  <Photo media={ticket} alt={name} />
                </span>
              </a>
              {below?.(ticket, name)}
            </li>
          );
        })}
      </ul>
      {open && <LargeTicket {...open} onClose={() => setOpen(null)} />}
    </>
  );
}

/** In front of everything else, as wide as the screen, and on white also in the dark: a scanner needs that. */
function LargeTicket({ ticket: { fullUrl, width, height }, name, onClose }: { ticket: TicketDTO; name: string; onClose: () => void }) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<"loading" | "shown" | "failed">("loading");
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog ref={ref} className="ticket" aria-label={name} onClose={onClose}>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <p className="mb-4 text-center text-[0.9375rem] text-soft">{t("bookings.ticket.bright")}</p>
        {state !== "shown" && (
          <p role="status" className="text-center">
            {t(state === "failed" ? "bookings.ticket.failed" : "common.loading")}
          </p>
        )}
        {state !== "failed" && (
          // Needs the sign-in, like a photo: see components/media/photo.tsx.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={fullUrl}
            alt={name}
            width={width}
            height={height}
            onLoad={() => setState("shown")}
            onError={() => setState("failed")}
            className="mx-auto block h-auto w-full max-w-[40rem]"
          />
        )}
      </div>
      <div className="flex justify-center p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <button type="button" className={buttonClass("secondary", "w-full max-w-[40rem]")} onClick={() => ref.current?.close()}>
          {t("common.close")}
        </button>
      </div>
    </dialog>
  );
}
