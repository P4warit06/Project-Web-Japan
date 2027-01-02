// How many pixels of a picture we keep. The browser makes it smaller before the upload, the server looks again.

/** `ticket`: the picture of a booking. Somebody will want to scan the code on it. */
export type PictureKind = "photo" | "ticket";

export const PHOTO_SIDE = 2048;

/** How long the longer side may be. A ticket may have as many pixels in all as a square photo, whatever its shape: the
 *  screenshot of a long page would otherwise become so narrow that no machine could read its code. */
export function longestSide(kind: PictureKind, width: number, height: number): number {
  if (kind === "photo") return PHOTO_SIDE;
  return Math.round(PHOTO_SIDE * Math.sqrt(Math.max(width, height) / Math.min(width, height)));
}
