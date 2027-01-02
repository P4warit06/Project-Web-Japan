// What belongs to a year. Pure, so the app, the demo and the tests share it.
// A day is "YYYY-MM-DD", a time is ISO text in UTC: both can be compared with < and >, and both begin with their year and month.
import type { MediaWithTrip } from "@/features/media/types";
import { addDays, dayNumber, tripSpan } from "@/features/plan/days";
import type { TripHead } from "@/features/trips/types";
import type { Days, LookBack, Span, YearDTO, YearMonth, YearStop } from "./types";

/** A memory or a photo: only what it takes to count it, and to choose some of many. */
export type Dated = {
  id: string;
  tripId: string;
  /** When it happened, or when it was taken. */
  at: string;
  /** How many of the two love it. */
  hearts: number;
  /** A photo that belongs to no memory. */
  isLoose?: boolean;
};
export type DatedMemory = Dated & { title: string };

/** As it stands in the address: "2026". */
export const readYear = (text: string): number | null => (/^[12]\d{3}$/.test(text) ? Number(text) : null);

const firstDay = (year: number) => `${year}-01-01`;
const lastDay = (year: number) => `${year}-12-31`;
const yearOf = (day: string) => Number(day.slice(0, 4));
const earlier = (a: string, b: string) => (a < b ? a : b);
const later = (a: string, b: string) => (a > b ? a : b);
const inOrder = <T extends { at: string }>(items: T[]) => items.sort((a, b) => a.at.localeCompare(b.at));

/** For `where`: from the first moment of the year to the last. */
export const inYear = (year: number) => ({ gte: new Date(firstDay(year)), lt: new Date(firstDay(year + 1)) });

/** The part of it that lies between these two days, if there is one. */
function cut({ first, last }: Days, from: string, to: string): Days | null {
  return first > to || last < from ? null : { first: later(first, from), last: earlier(last, to) };
}

/** The days on which the two were away in that year, trip by trip. A trip over New Year has its own days in both years,
 *  and days that are still to come do not count. */
export function spansIn(year: number, trips: TripHead[], today: string): Span[] {
  const spans = trips.flatMap((trip) => {
    const span = tripSpan(trip);
    const days = span && cut(span, firstDay(year), earlier(today, lastDay(year)));
    return days ? [{ tripId: trip.id, ...days }] : [];
  });
  return spans.sort((a, b) => a.first.localeCompare(b.first));
}

const daysOf = ({ first, last }: Days) => Array.from({ length: dayNumber(first, last) }, (_, i) => addDays(first, i));

/** Of one trip. It keeps the list short after a typing mistake, such as a trip from 0202 to 2026. */
const MOST_YEARS = 60;

/** The years with something in them, the latest first. `dated`: those of the memories and photos. */
export function yearsWithSomething(trips: TripHead[], dated: number[], today: string): number[] {
  const ofTrips = trips.flatMap((trip) => {
    const span = tripSpan(trip);
    if (!span || span.first > today) return [];
    const last = yearOf(earlier(span.last, today));
    return Array.from({ length: Math.min(MOST_YEARS, last - yearOf(span.first) + 1) }, (_, i) => last - i);
  });
  return [...new Set([...ofTrips, ...dated])].filter((year) => readYear(String(year)) !== null).sort((a, b) => b - a);
}

/** From 26 December to 31 January: the year that ends, or that has just ended. */
export function yearToLookBackOn(today: string): number | null {
  const day = today.slice(5);
  if (day >= "12-26") return yearOf(today);
  return day <= "01-31" ? yearOf(today) - 1 : null;
}

/** `hasMore`: whether that year has a memory or a photo. */
export function lookBack(trips: TripHead[], today: string, hasMore: boolean): LookBack | null {
  const year = yearToLookBackOn(today);
  if (year === null) return null;
  const spans = spansIn(year, trips, today);
  return spans.length > 0 || hasMore ? { year, spans } : null;
}

type Ranked<T> = { item: T; i: number; loose: number; turn: number };
const byRank = (a: Ranked<Dated>, b: Ranked<Dated>) =>
  b.item.hearts - a.item.hearts || a.loose - b.loose || a.turn - b.turn || a.i - b.i;

/** The `most` to show, if there are more. First those with the most hearts, and a photo of a memory before one without.
 *  Among equals the turn goes to the day with the fewest so far, or the first day would take all the room.
 *  `items` and the result: oldest first. */
export function choose<T extends Dated>(items: T[], most: number): T[] {
  if (items.length <= most) return items;
  const ranked: Ranked<T>[] = items.map((item, i) => ({ item, i, loose: item.isLoose ? 1 : 0, turn: 0 })).sort(byRank);
  const ofDay = new Map<string, number>();
  for (const one of ranked) {
    const day = one.item.at.slice(0, 10);
    one.turn = ofDay.get(day) ?? 0;
    ofDay.set(day, one.turn + 1);
  }
  return ranked.sort(byRank).slice(0, most).sort((a, b) => a.i - b.i).map(({ item }) => item);
}

/** What a month shows of a trip. */
const MOST_SHOWN = 3;

/** Month by month. Each memory and each photo stands in the month of its own date, also if its trip was at another time.
 *  The photos themselves come later, with `withPhotos`: only the few that are shown have to be read. */
export function arrangeYear({
  year,
  today,
  trips,
  memories,
  photos,
  undated,
}: {
  year: number;
  today: string;
  trips: TripHead[];
  /** Those of this year, oldest first. */
  memories: DatedMemory[];
  photos: Dated[];
  /** How many photos without a date each trip has. */
  undated: Map<string, number>;
}): YearDTO<Dated> {
  const spans = spansIn(year, trips, today);
  const away = new Set(spans.flatMap(daysOf));

  const months = Array.from({ length: 12 }, (_, i): YearMonth<Dated> => {
    const lastOfMonth = new Date(Date.UTC(year, i + 1, 0)).toISOString().slice(0, 10);
    const month = lastOfMonth.slice(0, 7);
    const isInMonth = ({ at }: Dated) => at.startsWith(month);
    const [allWritten, allTaken] = [memories.filter(isInMonth), photos.filter(isInMonth)];
    const stops = trips.flatMap((trip): { at: string; stop: YearStop<Dated> }[] => {
      const isOfTrip = ({ tripId }: { tripId: string }) => tripId === trip.id;
      const span = spans.find(isOfTrip);
      const days = span ? cut(span, `${month}-01`, lastOfMonth) : null;
      const [written, taken] = [allWritten.filter(isOfTrip), allTaken.filter(isOfTrip)];
      const [at] = [days?.first, written[0]?.at, taken[0]?.at].filter((time) => time !== undefined).sort();
      if (!at) return [];
      return [{
        at,
        stop: {
          trip,
          days,
          memories: { total: written.length, items: choose(written, MOST_SHOWN).map((memory) => ({ id: memory.id, title: memory.title })) },
          photos: { total: taken.length, items: choose(taken, MOST_SHOWN) },
        },
      }];
    });
    return {
      month,
      daysAway: [...away].filter((day) => day.startsWith(month)).length,
      stops: inOrder(stops).map(({ stop }) => stop),
    };
  }).filter(({ stops }) => stops.length > 0);

  const shown = new Set(months.flatMap(({ stops }) => stops.map(({ trip }) => trip.id)));
  const ofYear = trips.filter(({ id }) => shown.has(id));
  // A trip with dates counts in the years of its days. One without counts in those of its memories and photos.
  const noDates = ofYear.filter(({ startDate }) => startDate === null).map(({ id, title }) => ({ id, title }));
  return {
    year,
    until: year === yearOf(today) ? today : null,
    counts: { trips: spans.length + noDates.length, daysAway: away.size, memories: memories.length, photos: photos.length },
    spans,
    months,
    noDates,
    undated: ofYear.flatMap(({ id, title }) => {
      const count = undated.get(id);
      return count ? [{ id, title, photos: count }] : [];
    }),
  };
}

/** The photos that the page shows. */
export const photosToRead = ({ months }: YearDTO<Dated>): string[] =>
  months.flatMap(({ stops }) => stops.flatMap(({ photos }) => photos.items.map(({ id }) => id)));

/** Puts them into the year. One that has been deleted in the meantime stays out. */
export function withPhotos(year: YearDTO<Dated>, photos: MediaWithTrip[]): YearDTO {
  const byId = new Map(photos.map((photo) => [photo.id, photo]));
  const months = year.months.map((month) => ({
    ...month,
    stops: month.stops.map((stop) => ({ ...stop, photos: { ...stop.photos, items: stop.photos.items.flatMap(({ id }) => byId.get(id) ?? []) } })),
  }));
  return { ...year, months };
}

/** The trips of which the year has something, in the order of time. The days of a trip decide where it stands, and only
 *  without any what was written or photographed for it first. */
export function tripsIn(year: number, trips: TripHead[], today: string, dated: Dated[]): string[] {
  const spans = spansIn(year, trips, today).map(({ tripId, first }) => ({ tripId, at: first }));
  const away = new Set(spans.map(({ tripId }) => tripId));
  const others = dated.filter(({ tripId }) => !away.has(tripId));
  return [...new Set(inOrder([...spans, ...others.map(({ tripId, at }) => ({ tripId, at }))]).map(({ tripId }) => tripId))];
}
