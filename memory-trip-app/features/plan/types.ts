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

/** What a form sends, checked by schema.ts. */
export type PlanItemInput = {
  title: string;
  note: string | null;
  /** "YYYY-MM-DD" */
  day: string | null;
  startsAt: number | null;
  placeId: string | null;
};

/** The page shows the whole plan at once, so it has to end somewhere. */
export const MAX_PLAN_ITEMS = 200;

/** Why a line was not saved, as the message for the person. */
export type PlanProblem = "errors.notFound" | "plan.full" | "plan.noSuchDay" | "plan.noSuchPlace";

/** Saving a line does not lead to another page, so the page has to hear what was saved. */
export type PlanFormState = FormState & { saved?: { title: string; day: string | null } };
export const initialPlanState: PlanFormState = { ok: false };
