// Bookings and tickets (M22), as pages and the demo use them.

export const BOOKING_KINDS = ["flight", "train", "hotel", "entrance", "other"] as const;
export type BookingKind = (typeof BOOKING_KINDS)[number];

/** What a form sends, checked by schema.ts. Days are "YYYY-MM-DD", times minutes after midnight (0 to 1439), both as the
 *  ticket says: each as the clock shows at that place. */
export type BookingInput = {
  kind: BookingKind;
  title: string;
  day: string;
  startsAt: number | null;
  /** When it ends: landing, checking out. Null: on the same day, or nobody has said. */
  endDay: string | null;
  endsAt: number | null;
  number: string | null;
  address: string | null;
  note: string | null;
};

export type BookingDTO = BookingInput & { id: string; tripId: string; tickets: TicketDTO[] };

/** The picture of a ticket. It is no photo of the trip. */
export type TicketDTO = {
  id: string;
  width: number;
  height: number;
  /** A square of its top, 480 pixels wide. */
  thumbUrl: string;
  fullUrl: string;
};

/** The page shows all of a trip at once, and the saved trip carries their pictures, so both have to end somewhere. */
export const MAX_BOOKINGS = 50;
export const MAX_TICKETS = 3;

/** Why a booking was not saved, as the message for the person. */
export type BookingProblem = "errors.notFound" | "bookings.full" | "bookings.timesChanged";
