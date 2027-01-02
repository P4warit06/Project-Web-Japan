// A year of the two, to look back on. Nothing of it is stored: it is counted from the trips, memories and photos.
import type { TripBook } from "@/features/book/types";
import type { MediaWithTrip } from "@/features/media/types";
import type { MemoryDTO } from "@/features/memories/types";
import type { Found } from "@/features/search/types";
import type { TripHead } from "@/features/trips/types";

/** Days in a row, both ends included. */
export type Days = { first: string; last: string };
/** The days of a trip in a year. */
export type Span = Days & { tripId: string };

type TripName = Pick<TripHead, "id" | "title">;

/** What a month has of a trip. `Photo`: see `arrangeYear`. */
export type YearStop<Photo = MediaWithTrip> = {
  trip: TripHead;
  /** Its days in this month. Null: there are none, only something that was written or photographed for it. */
  days: Days | null;
  memories: Found<Pick<MemoryDTO, "id" | "title">>;
  photos: Found<Photo>;
};

export type YearMonth<Photo = MediaWithTrip> = {
  /** "2026-04" */
  month: string;
  daysAway: number;
  /** In the order of time. */
  stops: YearStop<Photo>[];
};

export type YearDTO<Photo = MediaWithTrip> = {
  year: number;
  /** Today, while the year is not over: this is how it looks so far. */
  until: string | null;
  counts: { trips: number; daysAway: number; memories: number; photos: number };
  spans: Span[];
  /** Only those with something in them. */
  months: YearMonth<Photo>[];
  /** Trips of this year that have no dates, so that nobody can count their days. */
  noDates: TripName[];
  /** Photos of its trips that nobody has given a day. They belong to no year. */
  undated: (TripName & { photos: number })[];
};

/** For the home page, around New Year. */
export type LookBack = Pick<YearDTO, "year" | "spans">;

export type YearBook = Pick<TripBook, "people" | "photoCount" | "missing"> & {
  year: number;
  /** In the order of time, each with what is from this year. */
  trips: Pick<TripBook, "id" | "title" | "description" | "startDate" | "endDate" | "cover" | "days">[];
};
