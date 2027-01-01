// What the page for tidying offers first for the ticked photos. Pure, so it can be tested without a browser.
import type { TidyMemory, TidyPhoto } from "./types";

/** Instead of the id of a memory: write a new one. */
export const NEW_MEMORY = "new";

const dayOf = (time: string) => time.slice(0, 10);

/** The id of the memory these photos most likely belong to: the only one of their day. None on that day: a new one.
 *  "" where several would do, where nobody knows the day, and for photos that all have their memory already: the app
 *  does not guess, the person chooses. */
export function likelyMemory(photos: Pick<TidyPhoto, "takenAt" | "memoryId">[], memories: TidyMemory[]): string {
  if (photos.every((photo) => photo.memoryId)) return "";
  if (memories.length === 0) return NEW_MEMORY;
  const days = new Set(photos.flatMap((photo) => (photo.takenAt ? dayOf(photo.takenAt) : [])));
  if (days.size !== 1) return "";
  const sameDay = memories.filter((memory) => days.has(dayOf(memory.happenedAt)));
  if (sameDay.length > 1) return "";
  return sameDay[0]?.id ?? NEW_MEMORY;
}

/** For a new memory: the moment at which the first of its photos was taken. */
export const oldestMoment = (photos: Pick<TidyPhoto, "takenAt">[]): string | null =>
  photos.flatMap((photo) => photo.takenAt ?? []).sort()[0] ?? null;
