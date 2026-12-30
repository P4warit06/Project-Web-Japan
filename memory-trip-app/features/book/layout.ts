// Puts a trip together as a book. Pure, so the app, the demo and the tests share it.
import type { MediaDTO } from "@/features/media/types";
import type { MemoryDTO } from "@/features/memories/types";
import type { PlaceDTO } from "@/features/places/types";
import { dayNumber, isTripDay } from "@/features/plan/days";
import type { TripHead } from "@/features/trips/types";
import { MAX_BOOK_MEMORIES, MAX_BOOK_PHOTOS, type BookDay, type BookPhoto, type PhotoRow, type TripBook } from "./types";

/** The room beside the line on an A4 page (components/book/book.css). */
const ROOM_MM = 160;
/** 200 dots per inch: sharp at reading distance. */
const PIXELS_PER_MM = 8;
/** The small file of a photo has 480 pixels on its longer side. A little less than 200 dpi is not visible. */
const SMALL_FILE = 480;
const SMALL_IS_ENOUGH = 560;

/** `full`: a row is full when the ratios of its photos add up to this, so it decides how high rows are.
 *  `least`: a row with less than this gets empty room, or a single upright photo would fill the page. */
type RowRule = { full: number; least: number };
const OF_A_MEMORY: RowRule = { full: 2, least: 1.3 };
const SMALL_PRINTS: RowRule = { full: 3.6, least: 3.6 };

/** Photos are never cut to fit. Only a very long or very high one loses its ends. */
const ratioOf = ({ width, height }: MediaDTO) => Math.min(3, Math.max(0.5, width / height)) || 1;
const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);

export function photoRows(media: MediaDTO[], { full, least }: RowRule): PhotoRow[] {
  const rows: MediaDTO[][] = [];
  let filled = full;
  for (const photo of media) {
    if (filled >= full) {
      rows.push([]);
      filled = 0;
    }
    rows[rows.length - 1].push(photo);
    filled += ratioOf(photo);
  }
  return rows.map((row) => {
    const taken = sum(row.map(ratioOf));
    const spare = Math.max(0, least - taken);
    return { photos: row.map((photo) => toBookPhoto(photo, (ROOM_MM * ratioOf(photo)) / (taken + spare))), spare };
  });
}

function toBookPhoto(media: MediaDTO, widthMm: number): BookPhoto {
  const ratio = ratioOf(media);
  const side = Math.round(widthMm * PIXELS_PER_MM * Math.max(1, 1 / ratio));
  const small = side <= SMALL_IS_ENOUGH;
  return { id: media.id, thumbUrl: media.thumbUrl, paperUrl: small ? media.thumbUrl : media.fullUrl, side: small ? SMALL_FILE : side, ratio };
}

export type BookSource = TripHead & {
  description: string | null;
  people: string[];
  /** The photo somebody chose for it. */
  cover: MediaDTO | null;
  places: PlaceDTO[];
  /** Oldest first, like the photos. */
  memories: Pick<MemoryDTO, "id" | "title" | "content" | "happenedAt">[];
  media: MediaDTO[];
  /** How many there are in all, if these are not all of them. */
  counts?: { memories: number; photos: number };
};

export function toBook(trip: BookSource): TripBook {
  const memories = trip.memories.slice(0, MAX_BOOK_MEMORIES);
  const media = trip.media.slice(0, MAX_BOOK_PHOTOS);
  const photosOf = (memoryId: string) => media.filter((photo) => photo.memoryId === memoryId);
  const inStory = new Set<string | null>(memories.map((m) => m.id));
  const loose = media.filter((photo) => !inStory.has(photo.memoryId));
  // If nobody chose a cover, better one that the story does not show again on the next page.
  const cover = trip.cover ?? loose[0] ?? memories.flatMap(({ id }) => photosOf(id)[0] ?? [])[0] ?? null;

  const days: BookDay[] = [];
  for (const { id, title, content, happenedAt } of memories) {
    const day = happenedAt.slice(0, 10);
    if (days.at(-1)?.day !== day) {
      days.push({ day, number: isTripDay(trip, day) ? dayNumber(trip.startDate!, day) : null, memories: [] });
    }
    days.at(-1)!.memories.push({ id, title, content, happenedAt, rows: photoRows(photosOf(id), OF_A_MEMORY) });
  }

  return {
    id: trip.id,
    title: trip.title,
    description: trip.description,
    startDate: trip.startDate,
    endDate: trip.endDate,
    people: trip.people,
    cover: cover && photoRows([cover], OF_A_MEMORY)[0],
    days,
    places: trip.places.map(({ id, name, address, note }) => ({ id, name, address, note })),
    morePhotos: photoRows(loose.filter((photo) => photo.id !== cover?.id), SMALL_PRINTS),
    missing: {
      memories: (trip.counts?.memories ?? trip.memories.length) - memories.length,
      photos: (trip.counts?.photos ?? trip.media.length) - media.length,
    },
  };
}

/** Is there anything to put into a book? */
export const isEmptyBook = (book: TripBook) => book.days.length === 0 && book.cover === null;
