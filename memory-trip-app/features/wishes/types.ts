import type { Person } from "@/features/auth/types";
import type { PlaceDetails } from "@/features/places/types";

/** A place the two want to see one day. It belongs to no trip until they take it into one. */
export type WishDTO = PlaceDetails & {
  /** Who wrote it down. Null: that person has left the book. */
  addedBy: Person | null;
  /** Who wants to go there. */
  hearts: Person[];
};

/** Enough to choose a wish from a list. */
export type WishName = Pick<WishDTO, "id" | "name">;

/** The page shows all of them at once, so it has to end somewhere. */
export const MAX_WISHES = 300;

/** Why nothing was saved, as the message for the person. */
export type WishProblem = "wishes.full" | "wishes.gone" | "wishes.noTrip";
