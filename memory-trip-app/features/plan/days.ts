// Which days a plan has and what stands on them. Pure, so the page, the server's check and the demo agree.
// Days are "YYYY-MM-DD": text that can be compared with < and >.
import type { TripHead } from "@/features/trips/types";

type Dates = Pick<TripHead, "startDate" | "endDate">;

const DAY_MS = 86_400_000;

/** Up to a month, a trip shows each of its days. On a longer one (nothing stops people from typing dates that
 *  are years apart) only the days that have a plan, and today. */
export const MAX_SHOWN_DAYS = 31;

/** First and last day. A trip without a start has no days, one without an end has a single day. */
export function tripSpan({ startDate, endDate }: Dates): { first: string; last: string } | null {
  return startDate ? { first: startDate, last: endDate ?? startDate } : null;
}

export function isTripDay(trip: Dates, day: string): boolean {
  const span = tripSpan(trip);
  return span !== null && day >= span.first && day <= span.last;
}

const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY_MS;

/** 1 for the first day of the trip. */
export const dayNumber = (first: string, day: string) => daysBetween(first, day) + 1;

export const addDays = (day: string, days: number) => new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10);

/** By how many days the whole trip has moved. 0 if it only became longer or shorter at one end. */
export function movedBy(before: Dates, after: Dates): number {
  const [was, is] = [tripSpan(before), tripSpan(after)];
  if (!was || !is) return 0;
  const first = daysBetween(was.first, is.first);
  return first * daysBetween(was.last, is.last) > 0 ? first : 0;
}

/** Every day of the trip, or null if there are too many to show. */
export function everyDay(trip: Dates): string[] | null {
  const span = tripSpan(trip);
  if (!span) return [];
  const length = dayNumber(span.first, span.last);
  if (length > MAX_SHOWN_DAYS) return null;
  return Array.from({ length }, (_, i) => addDays(span.first, i));
}

/** What can stand in a plan: a line of it, or the start or end of a booking. */
type Dated = { day: string | null; startsAt: number | null };

export type PlanDay<T extends Dated> = { day: string; number: number; items: T[] };

/** The clock ends at 1439, so lines without a time come after those that have one. */
const NO_TIME = 1440;

/** `items` in the order in which they shall stand if they have the same time. No line is ever left out: when the dates of
 *  a trip change, the lines whose day it no longer has come back as `outside`. */
export function arrangePlan<T extends Dated>(
  trip: Dates,
  items: T[],
  today: string,
): { days: PlanDay<T>[]; outside: T[]; ideas: T[] } {
  const inOrder = [...items].sort((a, b) => (a.startsAt ?? NO_TIME) - (b.startsAt ?? NO_TIME));
  const days = everyDay(trip) ?? [...new Set([today, ...items.flatMap((item) => item.day ?? [])])]
    .filter((day) => isTripDay(trip, day))
    .sort();
  return {
    days: days.map((day) => ({
      day,
      number: dayNumber(trip.startDate!, day),
      items: inOrder.filter((item) => item.day === day),
    })),
    outside: inOrder
      .filter((item) => item.day !== null && !isTripDay(trip, item.day))
      .sort((a, b) => a.day!.localeCompare(b.day!)),
    ideas: inOrder.filter((item) => item.day === null),
  };
}
