// Which days a plan has and what stands on them. Pure, so the page, the server's check and the demo agree.
// Days are "YYYY-MM-DD": text that can be compared with < and >.
import type { TripHead } from "@/features/trips/types";
import type { PlanItemDTO } from "./types";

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

/** 1 for the first day of the trip. */
function dayNumber(first: string, day: string): number {
  return (Date.parse(day) - Date.parse(first)) / DAY_MS + 1;
}

/** Every day of the trip, or null if there are too many to show. */
export function everyDay(trip: Dates): string[] | null {
  const span = tripSpan(trip);
  if (!span) return [];
  const length = dayNumber(span.first, span.last);
  if (length > MAX_SHOWN_DAYS) return null;
  const first = Date.parse(span.first);
  return Array.from({ length }, (_, i) => new Date(first + i * DAY_MS).toISOString().slice(0, 10));
}

export type PlanDay = { day: string; number: number; items: PlanItemDTO[] };

/** The clock ends at 1439, so lines without a time come after those that have one. */
const NO_TIME = 1440;

/** `items` in the order they were added. No line is ever left out: when the dates of a trip change, the lines
 *  whose day it no longer has come back as `outside`. */
export function arrangePlan(
  trip: Dates,
  items: PlanItemDTO[],
  today: string,
): { days: PlanDay[]; outside: PlanItemDTO[]; ideas: PlanItemDTO[] } {
  const inOrder = [...items].sort((a, b) => (a.startsAt ?? NO_TIME) - (b.startsAt ?? NO_TIME));
  const planned = [...new Set([today, ...items.map((item) => item.day)])]
    .filter((day) => day !== null && isTripDay(trip, day))
    .sort();
  const days = everyDay(trip) ?? planned;
  return {
    days: days.map((day) => ({
      day,
      number: dayNumber(trip.startDate!, day),
      items: inOrder.filter((item) => item.day === day),
    })),
    outside: inOrder
      .filter((item) => item.day !== null && !isTripDay(trip, item.day))
      .sort((a, b) => (a.day! < b.day! ? -1 : a.day! > b.day! ? 1 : 0)),
    ideas: inOrder.filter((item) => item.day === null),
  };
}
