export type BookState = {
  /** Null when nobody else is in the book. */
  partnerName: string | null;
  /** Set while one person wants to delete the whole book and the other has not agreed yet. */
  deletionRequest: { mine: boolean; at: string } | null;
};

/** `count`: the photos in the book. `bytes`: the size of these and of the pictures of tickets. `mine`: how many of both
 *  this person has added, those in the bin too. */
export type PhotoTotals = { count: number; bytes: number; mine: number };

/** What the page says after an action. Not done: too many downloads, a download that did not start, or
 *  something that is no longer the way the page had shown it. Done: the last three. */
export const DATA_MESSAGES = ["too-many", "failed", "changed", "asked", "kept", "taken-back"] as const;
export type DataMessage = (typeof DATA_MESSAGES)[number];

export const DATA_SECTION_ID = "your-data";
export const dataPage = (message: DataMessage) => `/settings?data=${message}#${DATA_SECTION_ID}`;
