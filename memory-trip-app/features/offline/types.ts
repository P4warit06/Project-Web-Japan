// "Read without internet": a copy of one trip that stays on the phone. The server makes it as a single page
// without any script (page.ts), the browser keeps it (copy.ts), and public/sw.js shows it when there is no
// internet. That file is loaded by the browser as it is and cannot import: the first four are repeated there.
export const COPY_CACHE = "saved-trip";
/** The address of the copy. There is always one at most. */
export const COPY_PATH = "/saved";
/** Says which trip it is, when it was saved and by whom. */
export const COPY_HEADER = "X-Saved-Trip";
export const COPY_DAYS = 30;

/** How the page ends. Without it the answer broke off on the way. */
export const COPY_END = "</html>\n";

/** In the address that makes the copy: "true" if the bookings shall be in it. */
export const WITH_BOOKINGS = "bookings";

export type SavedCopy = {
  tripId: string;
  title: string;
  /** The person who saved it. Nobody else gets to see it. */
  userId: string;
  /** ISO, a real moment. */
  savedAt: string;
  /** Are the bookings in it, with their numbers and their tickets? */
  withBookings: boolean;
};

// Titles can be in Thai, headers can not.
export const packCopy = (copy: SavedCopy): string => encodeURIComponent(JSON.stringify(copy));
export const unpackCopy = (header: string): SavedCopy => JSON.parse(decodeURIComponent(header));

export const isTooOld = ({ savedAt }: Pick<SavedCopy, "savedAt">, now = Date.now()): boolean => !(now - Date.parse(savedAt) < COPY_DAYS * 86_400_000);
