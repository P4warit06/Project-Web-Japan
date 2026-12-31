import type { MediaDTO } from "@/features/media/types";

export const MOODS = ["happy", "calm", "excited", "tired", "sad"] as const;
export type Mood = (typeof MOODS)[number];

/** What the other person adds to a memory: a heart, their own words, or both. */
export type MemorySide = { userId: string; name: string; heart: boolean; content: string | null };

export const MAX_SIDE_LENGTH = 4000;

export type MemoryDTO = {
  id: string;
  tripId: string;
  tripTitle: string;
  title: string;
  content: string;
  happenedAt: string; // ISO datetime
  mood: Mood | null;
  tags: string[];
  /** Who wrote it. Null: not known (from before the app kept it), or that person has left the book. */
  author: { id: string; name: string } | null;
  sides: MemorySide[];
  /** Photos attached to this memory, oldest first. */
  media: MediaDTO[];
};
