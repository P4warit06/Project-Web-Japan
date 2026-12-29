import type { SearchQuery } from "./types";

/** The address of a search. It holds everything, so that Back, a bookmark and "load more" work. */
export function searchHref({ text, tag, mood }: Partial<Pick<SearchQuery, "text" | "tag" | "mood">>): string {
  const params = new URLSearchParams();
  if (text) params.set("q", text);
  if (tag) params.set("tag", tag);
  if (mood) params.set("mood", mood);
  return params.size > 0 ? `/search?${params}` : "/search";
}
