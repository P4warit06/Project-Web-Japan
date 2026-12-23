export type BookState = {
  /** Null when nobody else is in the book. */
  partnerName: string | null;
  /** Set while one person wants to delete the whole book and the other has not agreed yet. */
  deletionRequest: { mine: boolean; at: string } | null;
};

/** `mine`: how many of the photos this person has added. */
export type PhotoTotals = { count: number; bytes: number; mine: number };

/** What the page says after a redirect: too many downloads, a download that did not start, or
 *  something that is no longer the way the page had shown it. */
export const DATA_MESSAGES = ["too-many", "failed", "changed"] as const;
export type DataMessage = (typeof DATA_MESSAGES)[number];

export const DATA_SECTION_ID = "your-data";
export const dataPage = (message: DataMessage) => `/settings?data=${message}#${DATA_SECTION_ID}`;
