export type BookState = {
  /** Null when nobody else is in the book. */
  partnerName: string | null;
  /** Set while one person wants to delete the whole book and the other has not agreed yet. */
  deletionRequest: { mine: boolean; at: string } | null;
};
