import "server-only";
import { requireMember } from "@/features/auth/dal";
import { db } from "@/lib/db";
import { countBookingsFor, getBookingFor, listBookingsFor } from "./core";
import type { BookingDTO } from "./types";

/** In the order in which they happen. Empty if the trip is missing OR belongs to another couple. */
export async function listBookings(tripId: string): Promise<BookingDTO[]> {
  const { coupleSpaceId } = await requireMember();
  return listBookingsFor(db, coupleSpaceId, tripId);
}

export async function countBookings(tripId: string): Promise<number> {
  const { coupleSpaceId } = await requireMember();
  return countBookingsFor(db, coupleSpaceId, tripId);
}

/** Null if missing OR owned by another couple. Pages should call notFound(). */
export async function getBooking(id: string): Promise<BookingDTO | null> {
  const { coupleSpaceId } = await requireMember();
  return getBookingFor(db, coupleSpaceId, id);
}
