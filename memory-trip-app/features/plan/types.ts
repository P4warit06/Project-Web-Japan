import type { FormState } from "@/features/common/types";
import type { PlaceDTO } from "@/features/places/types";

// One line of the plan, as pages and the demo use it.
export type PlanItemDTO = {
  id: string;
  tripId: string;
  /** "YYYY-MM-DD", or null for an idea that has no day yet. */
  day: string | null;
  /** Minutes after midnight (0 to 1439), as the clock shows there. Null: no fixed time. */
  startsAt: number | null;
  title: string;
  note: string | null;
  /** With what the link to the map needs. */
  place: Omit<PlaceDTO, "tripId" | "note"> | null;
};

/** Saving a line does not lead to another page, so the page has to hear what was saved. */
export type PlanFormState = FormState & { saved?: { title: string; day: string | null } };
