/** The small picture of a photo in the bin. Its normal address says "not found" meanwhile. */
export const binThumbUrl = (photoId: string) => `/api/bin/${photoId}`;

/** In the address of a page that opens right after a deletion: the entry in the bin. The page then offers the way back. */
export const BINNED = "binned";

/** `entryId` null: there was nothing to delete any more, so there is nothing to offer either. */
export function withBinned(path: string, entryId: string | null): string {
  if (!entryId) return path;
  const url = new URL(path, "http://here");
  url.searchParams.set(BINNED, entryId);
  return url.pathname + url.search + url.hash;
}
