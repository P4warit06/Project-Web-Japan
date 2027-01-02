// Puts a year together as a book, trip after trip. Pure, so the app, the demo and the tests share it.
import { bookDays, coverRow, type BookSource } from "@/features/book/layout";
import type { TripHead } from "@/features/trips/types";
import type { YearBook } from "./types";

type YearBookSource = Pick<YearBook, "year" | "people" | "missing" | "photoCount"> & {
  /** Those of which the year has something (`tripsIn`), with the photo that somebody chose for the cover of their own book. */
  trips: (TripHead & Pick<BookSource, "description" | "cover">)[];
  /** What goes into the book (`choose`), oldest first. */
  memories: (BookSource["memories"][number] & { tripId: string })[];
  media: BookSource["media"];
};

export function toYearBook({ trips, memories, media, ...book }: YearBookSource): YearBook {
  return {
    ...book,
    trips: trips.map(({ id, title, description, startDate, endDate, cover }) => {
      const story = { startDate, endDate, memories: memories.filter((m) => m.tripId === id), media: media.filter((photo) => photo.tripId === id) };
      // Its own book has a page for the cover. Here the story begins right below, so it is not shown there again.
      const isInStory = story.memories.some((m) => m.id === cover?.memoryId) && story.media.some((photo) => photo.id === cover?.id);
      const shown = isInStory ? null : cover;
      return { id, title, description, startDate, endDate, cover: shown && coverRow(shown), days: bookDays(story, shown) };
    }),
  };
}

/** Is there anything to put into a book? The names of the trips alone are not worth the paper. */
export const isEmptyYearBook = ({ trips }: YearBook) => trips.every((trip) => trip.days.length === 0 && trip.cover === null);
