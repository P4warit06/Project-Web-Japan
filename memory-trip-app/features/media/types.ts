// Photo contract shared by backend and frontend.
import type { Person } from "@/features/auth/types";
import type { FormState, MessageKeyString } from "@/features/common/types";
import type { MemoryDTO } from "@/features/memories/types";

export type MediaDTO = {
  id: string;
  tripId: string;
  /** The memory this photo illustrates, if any. */
  memoryId: string | null;
  width: number;
  height: number;
  /** When it was taken: a floating time as an ISO datetime, like `happenedAt` of a memory. Midnight if only the
   *  day is known. Null: nobody knows. */
  takenAt: string | null;
  /** When it was added. ISO datetime */
  createdAt: string;
  /** ~480px wide. Use for grids and lists. Requires the session cookie (same origin). */
  thumbUrl: string;
  /** Up to 2048px on the long side. Use for the full-screen view. */
  fullUrl: string;
};

/** Which photos to show: with one's own heart, with the heart of anybody, or with those of both. */
export type Hearts = "mine" | "any" | "both";

/** So many photos can get a day or a heart, go into a memory or be deleted in one go. */
export const MAX_PHOTOS_AT_ONCE = 200;

/** Photos that still need something: they are in no memory, or nobody has said from which day they are. */
export const STILL_TO_TIDY = ["loose", "undated"] as const;
export type StillToTidy = (typeof STILL_TO_TIDY)[number];

/** So many photos stand on one page for tidying. */
export const TIDY_PAGE_SIZE = 500;
/** Only what that page needs of a photo: there are many of them. */
export type TidyPhoto = Pick<MediaDTO, "id" | "memoryId" | "takenAt" | "thumbUrl"> & {
  /** Has it the heart of the person who looks at it? */
  loved: boolean;
};
export type TidyMemory = Pick<MemoryDTO, "id" | "title" | "happenedAt">;
export type TidyDTO = {
  photos: TidyPhoto[];
  nextCursor: string | null;
  /** Of the whole trip, whatever the page shows. */
  counts: Record<"all" | StillToTidy, number>;
  /** All memories of the trip, newest first. */
  memories: TidyMemory[];
};
/** Instead of the id of a memory: take the photos out of theirs. */
export const NO_MEMORY = "none";
/** `memoryId`: the memory that has just been written for the photos. `entryId`: where in the bin they are now. */
export type TidyFormState = FormState & { memoryId?: string; entryId?: string };

export type MediaWithTrip = MediaDTO & {
  tripTitle: string;
  /** Who loves it. */
  hearts: Person[];
};

/** Response body of an upload (multipart/form-data): POST /api/media and POST /api/tickets. */
export type UploadResponse = { ok: true } | { ok: false; error: MessageKeyString; status: number };

/** Hard server limit per file. The browser must shrink photos below this BEFORE upload
 *  (Vercel rejects request bodies over 4.5 MB). Aim for <= 2.5 MB after resizing. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
/** What the server accepts. The browser should upload image/jpeg or image/webp. */
export const ACCEPTED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
