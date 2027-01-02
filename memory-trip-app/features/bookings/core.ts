// Bookings and tickets (M22; see places/core.ts for the design notes). A booking number and a last name can be enough to
// change a flight. So nothing of this goes into the search, the log, the trip book or what the chatbot gets.
import type { Prisma } from "@/app/generated/prisma/client";
import type { Actor } from "@/features/audit/core";
import { putBookingIntoBin } from "@/features/bin/pack";
import { onlyChanges } from "@/features/common/form-values";
import { MediaError } from "@/features/media/errors";
import { deleteRowsWithFiles, storePicture } from "@/features/media/files";
import { processImage } from "@/features/media/image";
import type { Db } from "@/lib/db-client";
import { holdBook } from "@/lib/db-lock";
import type { StorageProvider } from "@/lib/storage/types";
import { inOrder, whenProblem } from "./days";
import { MAX_BOOKINGS, MAX_TICKETS, type BookingDTO, type BookingInput, type BookingKind, type BookingProblem, type TicketDTO } from "./types";
import { ticketThumbUrl, ticketUrl } from "./urls";

export const oldestFirst = [{ createdAt: "asc" as const }, { id: "asc" as const }];

export const ticketSelect = { id: true, width: true, height: true } satisfies Prisma.TicketSelect;

const toTicketDTO = ({ id, width, height }: Omit<TicketDTO, "thumbUrl" | "fullUrl">): TicketDTO => ({
  id,
  width,
  height,
  thumbUrl: ticketThumbUrl(id),
  fullUrl: ticketUrl(id),
});

const fieldsSelect = {
  kind: true,
  title: true,
  day: true,
  startsAt: true,
  endDay: true,
  endsAt: true,
  number: true,
  address: true,
  note: true,
} satisfies Prisma.BookingSelect;

export const bookingSelect = {
  ...fieldsSelect,
  id: true,
  tripId: true,
  tickets: { select: ticketSelect, orderBy: oldestFirst },
} satisfies Prisma.BookingSelect;

const dayOf = (date: Date) => date.toISOString().slice(0, 10);

/** The row as the form knows it. */
const toInput = <T extends Prisma.BookingGetPayload<{ select: typeof fieldsSelect }>>(row: T) => ({
  ...row,
  kind: row.kind as BookingKind, // a CHECK in the database allows nothing else
  day: dayOf(row.day),
  endDay: row.endDay && dayOf(row.endDay),
});

export const toBookingDTO = (row: Prisma.BookingGetPayload<{ select: typeof bookingSelect }>): BookingDTO => ({
  ...toInput(row),
  tickets: row.tickets.map(toTicketDTO),
});

/** In the order in which they happen. Empty if the trip is not in this couple space. */
export async function listBookingsFor(db: Db, coupleSpaceId: string, tripId: string): Promise<BookingDTO[]> {
  const rows = await db.booking.findMany({ where: { tripId, trip: { coupleSpaceId } }, select: bookingSelect, orderBy: oldestFirst });
  return rows.map(toBookingDTO).sort(inOrder);
}

export const countBookingsFor = (db: Db, coupleSpaceId: string, tripId: string): Promise<number> =>
  db.booking.count({ where: { tripId, trip: { coupleSpaceId } } });

/** Null if missing OR not in this couple space. */
export async function getBookingFor(db: Db, coupleSpaceId: string, id: string): Promise<BookingDTO | null> {
  const row = await db.booking.findFirst({ where: { id, trip: { coupleSpaceId } }, select: bookingSelect });
  return row && toBookingDTO(row);
}

const toDate = (day: string) => new Date(day);

/** Returns the new id, or why it was not saved. `newId`: see `createPlaceFor`. */
export async function createBookingFor(
  db: Db,
  coupleSpaceId: string,
  tripId: string,
  input: BookingInput,
  newId?: string,
): Promise<{ id: string } | BookingProblem> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const trip = await tx.trip.findFirst({
      where: { id: tripId, coupleSpaceId },
      select: { _count: { select: { bookings: { where: { id: { not: newId } } } } } },
    });
    if (!trip) return "errors.notFound";
    if (trip._count.bookings >= MAX_BOOKINGS) return "bookings.full";
    return tx.booking.upsert({
      where: { id: newId ?? "", tripId },
      create: { ...input, day: toDate(input.day), endDay: input.endDay && toDate(input.endDay), id: newId, tripId },
      update: {},
      select: { id: true },
    });
  });
}

/** Returns the trip id (for redirects), or why it was not saved. `was`: see `updatePlaceFor`. */
export async function updateBookingFor(
  db: Db,
  coupleSpaceId: string,
  id: string,
  input: BookingInput,
  was?: BookingInput,
): Promise<{ tripId: string } | BookingProblem> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const row = await tx.booking.findFirst({ where: { id, trip: { coupleSpaceId } }, select: { ...fieldsSelect, tripId: true } });
    if (!row) return "errors.notFound";
    const { day, endDay, ...changes } = onlyChanges(input, was);
    // The form fits together, but the other one may have saved another time meanwhile.
    const now = { ...toInput(row), ...changes, ...(day !== undefined && { day }), ...(endDay !== undefined && { endDay }) };
    if (whenProblem(now)) return "bookings.timesChanged";
    await tx.booking.update({
      where: { id },
      data: { ...changes, day: day && toDate(day), endDay: endDay && toDate(endDay) },
      select: { id: true },
    });
    return { tripId: row.tripId };
  });
}

/** Puts the booking with its pictures into the bin. Null if not found in this couple space. */
export async function deleteBookingFor(db: Db, coupleSpaceId: string, id: string): Promise<{ tripId: string; entryId: string } | null> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    return putBookingIntoBin(tx, coupleSpaceId, id);
  });
}

/** Validates, re-encodes and stores the picture of a ticket. Throws MediaError for expected failures. */
export async function addTicketFor(
  db: Db,
  storage: StorageProvider,
  actor: Actor,
  { bookingId, file }: { bookingId: string; file: Buffer },
): Promise<TicketDTO> {
  const checkBooking = async (tx: Pick<Db, "booking">) => {
    const booking = await tx.booking.findFirst({
      where: { id: bookingId, trip: { coupleSpaceId: actor.coupleSpaceId } },
      select: { _count: { select: { tickets: true } } },
    });
    if (!booking) throw new MediaError("errors.notFound", 404);
    if (booking._count.tickets >= MAX_TICKETS) throw new MediaError("errors.ticketsFull", 409);
  };
  await checkBooking(db); // first of all: no work for a picture that has no place here
  const image = await processImage(file, "ticket");
  const row = await storePicture(db, storage, actor, image, async (tx, columns) => {
    await checkBooking(tx); // again: others may have been faster
    return tx.ticket.create({ data: { ...columns, bookingId }, select: ticketSelect });
  });
  return toTicketDTO(row);
}

/** Image bytes for the authenticated route. Null if missing OR not in this couple space. */
export async function readTicketFor(db: Db, storage: StorageProvider, coupleSpaceId: string, id: string, size: "thumb" | "full") {
  const row = await db.ticket.findFirst({
    where: { id, coupleSpaceId },
    select: { storageKey: true, thumbnailKey: true, mimeType: true },
  });
  const data = row && (await storage.get(size === "thumb" ? row.thumbnailKey : row.storageKey));
  return data ? { data, mimeType: row.mimeType } : null;
}

/** Deletes one picture for good: only whole bookings go into the bin. False if not found in this couple space. */
export async function deleteTicketFor(db: Db, coupleSpaceId: string, id: string): Promise<boolean> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    if (!(await tx.ticket.count({ where: { id, coupleSpaceId } }))) return false;
    await deleteRowsWithFiles(tx, "Ticket", { coupleSpaceId, id });
    return true;
  });
}
