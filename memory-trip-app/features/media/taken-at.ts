// When a photo was taken: what its camera says, or the day somebody chose. A floating time (what the clock showed
// there), like the time of a memory. Pure, so the browser, the server and the demo check it the same way.
import type { MediaDTO } from "./types";

const TIME = /^(\d{4}-\d\d-\d\d)T(\d\d:\d\d:\d\d)$/;
const DAY = /^\d{4}-\d\d-\d\d$/;

/** Older than any photo. */
const FIRST_DAY = "1826-01-01";
/** A camera whose clock was never set says 1970, 1980 or 2000-01-01 00:00. The first digital photos are later than 1980. */
const FIRST_CAMERA_DAY = "1990-01-01";
const UNSET_CLOCK = "2000-01-01T00:00";

/** The last day that has begun anywhere on earth. The server does not know where the person is. */
const lastDay = (now: Date) => new Date(now.getTime() + 14 * 3_600_000).toISOString().slice(0, 10);

/** A real day (not 31 February) between the first photo and today, as midnight; otherwise null. */
export function readDay(day: string, now = new Date()): Date | null {
  if (!DAY.test(day) || day < FIRST_DAY || day > lastDay(now)) return null;
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day) ? date : null;
}

/** What a camera wrote, as "YYYY-MM-DDTHH:mm:ss". Null if that cannot be true: a wrong date is worse than none. */
export function readTakenAt(text: string, now = new Date()): Date | null {
  const day = TIME.exec(text)?.[1];
  if (!day || day < FIRST_CAMERA_DAY || text.startsWith(UNSET_CLOCK) || !readDay(day, now)) return null;
  const date = new Date(`${text}Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text) ? date : null; // not 24:00 or 12:75
}

/** A photo without a date that somebody puts into a memory is from the day of that memory. */
export const startOfDay = (time: Date) => new Date(`${time.toISOString().slice(0, 10)}T00:00:00Z`);

export type PhotoDay<T> = { day: string | null; photos: T[] };

/** Neighbours of the same day together, in the order they come. `day` null: nobody knows. */
export function byDay<T extends Pick<MediaDTO, "takenAt">>(photos: T[]): PhotoDay<T>[] {
  const days: PhotoDay<T>[] = [];
  for (const photo of photos) {
    const day = photo.takenAt?.slice(0, 10) ?? null;
    if (days.length === 0 || days[days.length - 1].day !== day) days.push({ day, photos: [] });
    days[days.length - 1].photos.push(photo);
  }
  return days;
}

type Dated = Pick<MediaDTO, "id" | "takenAt" | "createdAt">;
const placeInTime = (photo: Dated) => [photo.takenAt ?? "~", photo.createdAt, photo.id].join(" "); // "~" comes after every digit

/** `oldestPhotoFirst` and `newestPhotoFirst` of mapper.ts, for the demo, which has no database. */
export const byOldest = (a: Dated, b: Dated) => (placeInTime(a) < placeInTime(b) ? -1 : 1);
export const byNewest = (a: Dated, b: Dated) => byOldest(b, a);
