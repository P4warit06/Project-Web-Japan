// One line of the packing list, as pages and the demo use it.
export type PackingItemDTO = {
  id: string;
  tripId: string;
  name: string;
  /** Who takes care of it: a person of this book. Null: both. */
  carrierId: string | null;
  packed: boolean;
};

/** Somebody who can carry something. */
export type Carrier = { id: string; name: string };

export type PackingListDTO = {
  /** In the order they were written down. */
  items: PackingItemDTO[];
  /** The one or two people of the book, the owner first. */
  people: Carrier[];
};

export const MAX_PACKING_ITEMS = 200;
export const MAX_PACKING_NAME = 80;

/** Keys of what a trip to Japan usually needs: "packing.starter.passport" and so on in the i18n messages. */
export const STARTER_KEYS = [
  "passport",
  "bookings",
  "yen",
  "cards",
  "icCard",
  "sim",
  "adapter",
  "charger",
  "medicine",
  "clothes",
  "shoes",
  "towel",
] as const;
