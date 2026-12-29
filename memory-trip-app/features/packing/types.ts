// One line of the packing list, as pages and the demo use it.
export type PackingItemDTO = {
  id: string;
  tripId: string;
  name: string;
  /** Who takes care of it: a person of this book. Null: both. */
  carrierId: string | null;
  packed: boolean;
};
