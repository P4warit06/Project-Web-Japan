import "server-only";
import { requireMember } from "@/features/auth/dal";
import { db } from "@/lib/db";
import { listTagsFor, searchFor } from "./core";
import type { SearchQuery, SearchResults } from "./types";

export async function searchBook(query: SearchQuery): Promise<SearchResults> {
  const { coupleSpaceId } = await requireMember();
  return searchFor(db, coupleSpaceId, query);
}

/** All tags of the book, for the filter. */
export async function listTags(): Promise<string[]> {
  const { coupleSpaceId } = await requireMember();
  return listTagsFor(db, coupleSpaceId);
}
