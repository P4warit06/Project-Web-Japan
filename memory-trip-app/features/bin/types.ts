// The bin, as server and browser both know it.
import type { FormState } from "@/features/common/types";

/** So long a deleted thing can come back. */
export const BIN_DAYS = 30;

export type BinKind = "trip" | "memory" | "booking" | "photos";

/** Why something cannot come back. */
export type BinProblem = "notFound" | "tripFirst";
export const BIN_PROBLEMS: Record<BinProblem, string> = { notFound: "errors.binGone", tripFirst: "errors.binTripFirst" };

/** One deletion. What was deleted together comes back together. */
export type BinEntryDTO = {
  id: string;
  kind: BinKind;
  /** The trip itself, or the one it was in. */
  tripId: string;
  tripTitle: string;
  /** Its trip is in the bin as well, and has to come back first. */
  needsTrip: boolean;
  /** Only for a memory. */
  memory: { id: string; title: string } | null;
  /** Only for a booking. */
  booking: { id: string; title: string } | null;
  /** How many memories a trip had. */
  memories: number;
  photos: number;
  /** The first of them, small. */
  some: { id: string; thumbUrl: string }[];
  /** ISO datetime */
  deletedAt: string;
  /** From 30 down to 1. */
  daysLeft: number;
};

/** `back`: what has come back, to say so and to lead there. */
export type BringBackState = FormState & { back?: BinEntryDTO };
