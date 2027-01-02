import type { MediaDTO } from "@/features/media/types";
import type { MemoryDTO } from "@/features/memories/types";
import type { TripSummary } from "@/features/trips/types";
import type { LookBack } from "@/features/years/types";

/** A memory of an earlier year, with just what the home page shows of it. */
export type PastMemory = Pick<MemoryDTO, "id" | "tripId" | "tripTitle" | "title" | "happenedAt"> & {
  /** Only the beginning. */
  content: string;
  yearsAgo: number;
  /** The same day and month as today, not just near it. */
  onTheDay: boolean;
  photo: Pick<MediaDTO, "thumbUrl" | "fullUrl" | "width" | "height"> | null;
};

export type MemoryDay = {
  /** False: the day itself has none, these are from the days around it. */
  onTheDay: boolean;
  memories: PastMemory[]; // 1 to 3, the latest year first
};

/** Days until a trip begins, or the day it is on. */
export type TripDays = { id: string; title: string } & (
  | { state: "ahead"; days: number }
  | { state: "now"; day: number; days: number }
);

export type Dashboard = {
  latestTrips: TripSummary[]; // max 3
  recentMemories: MemoryDTO[]; // max 5
  counts: { trips: number; places: number; memories: number };
  /** The trip that is going on, otherwise the next one. */
  tripDays: TripDays | null;
  /** The trip a new memory most likely belongs to. Null: there is no trip yet. */
  memoryTripId: string | null;
  memoryDay: MemoryDay | null;
  /** Around New Year: the year that ends, if it has anything to look back on. */
  lookBack: LookBack | null;
};
