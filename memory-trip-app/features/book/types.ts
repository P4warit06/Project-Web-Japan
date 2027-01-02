// A trip as a book to print. Everything in the order in which it is read.
import type { MemoryDTO } from "@/features/memories/types";
import type { PlaceDTO } from "@/features/places/types";

/** A photo in its place on the paper. */
export type BookPhoto = {
  id: string;
  /** The small file, for the preview. */
  thumbUrl: string;
  /** What goes on paper: the small file too where that is sharp enough. */
  paperUrl: string;
  /** How many pixels its longer side needs there. */
  side: number;
  /** Width divided by height. */
  ratio: number;
};

/** Photos side by side, all equally high. `spare`: room that stays empty at the end, as the ratio of one more photo. */
export type PhotoRow = { photos: BookPhoto[]; spare: number };

export type BookMemory = Pick<MemoryDTO, "id" | "title" | "content" | "happenedAt" | "author" | "sides"> & { rows: PhotoRow[] };

/** `number`: which day of the trip it is, or null for a day outside its dates. */
export type BookDay = {
  day: string;
  number: number | null;
  memories: BookMemory[];
  /** Photos of this day that belong to no memory. */
  photos: PhotoRow[];
};

export type TripBook = {
  id: string;
  title: string;
  description: string | null;
  startDate: string | null;
  endDate: string | null;
  /** The names of the two. */
  people: string[];
  cover: PhotoRow | null;
  days: BookDay[];
  places: Pick<PlaceDTO, "id" | "name" | "address" | "note">[];
  /** Photos that belong to no memory and have no date. */
  morePhotos: PhotoRow[];
  /** How many photos the trip has: all of them, or those with the hearts that were asked for. */
  photoCount: number;
  /** What did not fit into the book (MAX_BOOK_MEMORIES, MAX_BOOK_PHOTOS). */
  missing: { memories: number; photos: number };
};

/** A phone has to hold the whole book at once to print it. */
export const MAX_BOOK_MEMORIES = 200;
export const MAX_BOOK_PHOTOS = 300;
