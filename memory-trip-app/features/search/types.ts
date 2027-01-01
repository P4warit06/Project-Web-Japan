import type { MemoryDTO, Mood } from "@/features/memories/types";
import type { PlaceDetails, PlaceWithTrip } from "@/features/places/types";
import type { TripSummary } from "@/features/trips/types";
import type { Words } from "./text";

/** What the address of the search page asks for. */
export type SearchQuery = Words & { tag: string | null; mood: Mood | null; cursor: string | null };

/** `total` counts everything that was found, `items` holds what is shown. */
export type Found<T> = { total: number; items: T[] };

export type SearchResults = {
  /** Always empty when a tag or a mood is chosen: only memories have those. `description` only where the title does
   *  not show why the trip was found. */
  trips: Found<TripSummary & { description: string | null }>;
  places: Found<PlaceWithTrip>;
  wishes: Found<PlaceDetails>;
  /** Newest first. Long texts are cut to the part where the word is. */
  memories: Found<MemoryDTO> & { nextCursor: string | null; isFirstPage: boolean };
};
