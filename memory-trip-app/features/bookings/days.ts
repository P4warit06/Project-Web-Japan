// When a booking begins and ends. Pure, so the form's check, the plan, the saved trip and the demo agree.
import { addDays } from "@/features/plan/days";
import type { BookingDTO, BookingInput } from "./types";

export type When = Pick<BookingInput, "kind" | "day" | "startsAt" | "endDay" | "endsAt">;

/** What cannot be true about its days and times: at which field, and what to say there. */
export function whenProblem({ kind, day, startsAt, endDay, endsAt }: When): { field: "endDay" | "endsAt"; message: string } | null {
  const isFlight = kind === "flight"; // over the date line it lands on the day before, or on the same day at an earlier time
  if (endDay) {
    if (endDay < (isFlight ? addDays(day, -1) : day)) return { field: "endDay", message: "errors.endsBefore" };
    const isBackwards = endDay === day && startsAt !== null && endsAt !== null && endsAt < startsAt;
    return isBackwards && !isFlight ? { field: "endsAt", message: "errors.endsBefore" } : null;
  }
  // Nobody checks out on the day they check in, and nobody lands before they start. So another day is meant.
  const needsDay = endsAt !== null && (kind === "hotel" || (startsAt !== null && endsAt < startsAt));
  return needsDay ? { field: "endDay", message: "errors.endDayMissing" } : null;
}

/** By day and by the clock. Without a time it comes last on its day, as in the plan. */
export const inOrder = (a: BookingDTO, b: BookingDTO): number => a.day.localeCompare(b.day) || (a.startsAt ?? 1440) - (b.startsAt ?? 1440);

/** A line of the plan: where a booking begins, or where it ends. */
export type Stop = { booking: BookingDTO; isEnd: boolean; day: string; startsAt: number | null };

/** What ends on another day stands in the plan twice: check-in and check-out. */
export const stopsOf = (bookings: BookingDTO[]): Stop[] =>
  bookings.flatMap((booking) => {
    const { day, startsAt, endDay, endsAt } = booking;
    const start = { booking, isEnd: false, day, startsAt };
    return endDay && endDay !== day ? [start, { booking, isEnd: true, day: endDay, startsAt: endsAt }] : [start];
  });
