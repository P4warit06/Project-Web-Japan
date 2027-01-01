// What "today" means for the home page. Pure, and shared with the demo. A day is "YYYY-MM-DD" as in
// lib/today.ts. Everything is counted in UTC, where every day has 24 hours.
import type { TripHead } from "@/features/trips/types";
import type { MemoryDay, PastMemory, TripDays } from "./types";

const DAY = 86_400_000;
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const addDays = (day: string, days: number) => dayOf(Date.parse(day) + days * DAY);
export const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY;

/** The same day in another year. 29 February becomes 1 March in a year that does not have it. */
export function addYears(day: string, years: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return dayOf(Date.UTC(y + years, m - 1, d));
}
export const yearsEarlier = (day: string, years: number) => addYears(day, -years);

// ---- memories of earlier years ------------------------------------------------

/** Where to look in one earlier year. Each "to" is the first day that no longer counts. */
export type YearWindow = { yearsAgo: number; from: string; to: string; dayFrom: string; dayTo: string };

const YEARS_BACK = 60;
const DAYS_AROUND = 3;
export const MOST_MEMORIES = 3;

/** The day itself, and three days on either side of it, in each earlier year.
 *
 *  The day ends where tomorrow begins. So in a year without 29 February, the memories of a 29 February come
 *  on the 28th (tomorrow is 1 March), and on 29 February itself only leap years have a memory of the day. */
export function yearWindows(today: string): YearWindow[] {
  const thisYear = `${today.slice(0, 4)}-01-01`;
  return Array.from({ length: YEARS_BACK }, (_, i) => {
    const yearsAgo = i + 1;
    const dayFrom = yearsEarlier(today, yearsAgo);
    const to = addDays(dayFrom, DAYS_AROUND + 1);
    return {
      yearsAgo,
      from: addDays(dayFrom, -DAYS_AROUND),
      to: to < thisYear ? to : thisYear, // on 30 December, last 2 January is still this year
      dayFrom,
      dayTo: yearsEarlier(addDays(today, 1), yearsAgo),
    };
  });
}

/** The memories of the day; if it has none, those around it. Of too many, every year gets its turn, the
 *  latest first, and in a year one with a photo comes before one without. */
export function chooseMemories(found: PastMemory[]): MemoryDay | null {
  const ofTheDay = found.filter((m) => m.onTheDay);
  const pool = ofTheDay.length > 0 ? ofTheDay : found;
  if (pool.length === 0) return null;

  const byTime = (a: PastMemory, b: PastMemory) =>
    a.yearsAgo - b.yearsAgo || a.happenedAt.localeCompare(b.happenedAt) || a.id.localeCompare(b.id);
  const sorted = [...pool].sort((a, b) => Number(!a.photo) - Number(!b.photo) || byTime(a, b));
  const taken = new Map<number, number>();
  const turns = sorted.map((memory) => {
    const turn = taken.get(memory.yearsAgo) ?? 0;
    taken.set(memory.yearsAgo, turn + 1);
    return { memory, turn };
  });
  return {
    onTheDay: ofTheDay.length > 0,
    memories: turns
      .sort((a, b) => a.turn - b.turn || a.memory.yearsAgo - b.memory.yearsAgo)
      .slice(0, MOST_MEMORIES)
      .map(({ memory }) => memory)
      .sort(byTime),
  };
}

// ---- trips --------------------------------------------------------------------
// All of these take the trips as the app lists them: the latest start first, those without a date last.

type Dated = Pick<TripHead, "startDate" | "endDate">;

/** Without an end date only the first day counts. Of two at once, the one that began last wins: it is the
 *  side trip, and the longer one comes back when it is over. */
const goingOn = <T extends Dated>(trips: T[], today: string): T | undefined =>
  trips.find((t) => t.startDate !== null && t.startDate <= today && today <= (t.endDate ?? t.startDate));

const nextTrip = <T extends Dated>(trips: T[], today: string): T | undefined =>
  trips.findLast((t) => t.startDate !== null && t.startDate > today);

/** The trip you are on, otherwise the next one. */
export function tripDays(trips: TripHead[], today: string): TripDays | null {
  const now = goingOn(trips, today);
  if (now?.startDate) {
    return {
      id: now.id,
      title: now.title,
      state: "now",
      day: daysBetween(now.startDate, today) + 1,
      days: daysBetween(now.startDate, now.endDate ?? now.startDate) + 1,
    };
  }
  const next = nextTrip(trips, today);
  return next?.startDate ? { id: next.id, title: next.title, state: "ahead", days: daysBetween(today, next.startDate) } : null;
}

/** The trip a wish most likely goes into: the one you are on, or the next one, or one without a date yet. */
export function tripForWish<T extends Dated>(trips: T[], today: string): T | undefined {
  return goingOn(trips, today) ?? nextTrip(trips, today) ?? trips.find((t) => t.startDate === null) ?? trips[0];
}

/** The trip a new memory most likely belongs to: the one you are on, or came back from last. If none has
 *  begun, one without a date, because it may have been long ago; a trip still to come only when that is all. */
export function tripForMemory<T extends Dated>(trips: T[], today: string): T | undefined {
  return (
    goingOn(trips, today) ??
    trips.find((t) => t.startDate !== null && t.startDate <= today) ??
    trips.find((t) => t.startDate === null) ??
    nextTrip(trips, today)
  );
}
