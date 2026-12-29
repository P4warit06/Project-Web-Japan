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
  place: { id: string; name: string } | null;
};
