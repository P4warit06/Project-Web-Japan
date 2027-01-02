// Reads what goes into the saved copy of a trip (see places/core.ts for the design notes).
import type { Db } from "@/lib/db-client";
import { bookingSelect, oldestFirst, ticketSelect, toBookingDTO } from "@/features/bookings/core";
import { inOrder } from "@/features/bookings/days";
import type { BookingDTO } from "@/features/bookings/types";
import { getPackingListFor } from "@/features/packing/core";
import type { PackingListDTO } from "@/features/packing/types";
import { getPlanFor } from "@/features/plan/core";
import type { PlanItemDTO } from "@/features/plan/types";
import { getTripFor } from "@/features/trips/core";
import type { TripDetail } from "@/features/trips/types";

export type PictureFile = { key: string; mimeType: string };

/** With more than this the copy would take too long on its way to the phone. Most trips need a few megabytes. */
export const MAX_TICKET_BYTES = 12 * 1024 * 1024;

export type TripToSave = {
  trip: TripDetail;
  plan: PlanItemDTO[];
  packing: PackingListDTO;
  /** Null: there are some, but this person does not want them in the copy. */
  bookings: BookingDTO[] | null;
  /** The small files of all photos of the trip, by id. */
  photos: Map<string, PictureFile>;
  /** The large files of those tickets for which there is room, by id. */
  tickets: Map<string, PictureFile>;
};

/** Null if the trip is not in this couple space. */
export async function readTripToSaveFor(
  db: Db,
  coupleSpaceId: string,
  tripId: string,
  { withBookings = false }: { withBookings?: boolean } = {},
): Promise<TripToSave | null> {
  const [trip, plan, packing, photos, rows] = await Promise.all([
    getTripFor(db, coupleSpaceId, tripId),
    getPlanFor(db, coupleSpaceId, tripId),
    getPackingListFor(db, coupleSpaceId, tripId),
    db.mediaAsset.findMany({ where: { coupleSpaceId, tripId }, select: { id: true, thumbnailKey: true, mimeType: true } }),
    db.booking.findMany({
      where: { tripId, trip: { coupleSpaceId } },
      orderBy: oldestFirst,
      select: { ...bookingSelect, tickets: { orderBy: oldestFirst, select: { ...ticketSelect, storageKey: true, mimeType: true, sizeBytes: true } } },
    }),
  ]);
  if (!trip || !plan || !packing) return null;
  const isLeftOut = rows.length > 0 && !withBookings;
  const bookings = isLeftOut ? null : rows.map(toBookingDTO).sort(inOrder);
  return {
    trip,
    plan: plan.items,
    packing,
    bookings,
    photos: new Map(photos.map(({ id, thumbnailKey: key, mimeType }) => [id, { key, mimeType }])),
    tickets: ticketsWithRoom(bookings ?? [], new Map(rows.flatMap((row) => row.tickets).map((ticket) => [ticket.id, ticket]))),
  };
}

type TicketFile = { storageKey: string; mimeType: string; sizeBytes: number };

/** In the order of the trip, as many as there is room for. */
function ticketsWithRoom(bookings: BookingDTO[], files: Map<string, TicketFile>): Map<string, PictureFile> {
  const chosen = new Map<string, PictureFile>();
  let room = MAX_TICKET_BYTES;
  for (const { id } of bookings.flatMap((booking) => booking.tickets)) {
    const { storageKey: key, mimeType, sizeBytes } = files.get(id)!;
    if (sizeBytes > room) continue; // a smaller one may still fit
    room -= sizeBytes;
    chosen.set(id, { key, mimeType });
  }
  return chosen;
}
