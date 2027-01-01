// Search in trips, places, wishes and memories (see places/core.ts for the design notes).
//
// The words are found with `strpos` and not with Prisma's `contains`. That one sends LIKE '%…%', where % _ and \ in
// the word are wildcards, and it is slow in Thai text: 110 to 390 ms for 5,000 memories instead of 40 to 60.
import { Prisma } from "@/app/generated/prisma/client";
import type { Db } from "@/lib/db-client";
import { PAGE_SIZE } from "@/features/common/pagination";
import { memorySelect, toMemoryDTO } from "@/features/memories/core";
import { detailsSelect, placeSelect, toPlaceDTO } from "@/features/places/core";
import { summarySelect, toTripSummary, tripOrder } from "@/features/trips/core";
import { newestWishFirst } from "@/features/wishes/core";
import { excerpt, foundIn, sidesFound, type Word } from "./text";
import type { SearchQuery, SearchResults } from "./types";

/** Only memories have pages here. For the others, one more word is quicker than turning pages. */
export const MAX_SHOWN = 10;

const { sql, join } = Prisma;

const isIn = (text: Prisma.Sql, word: Word) => sql`(${join(word.map((spelling) => sql`strpos(${text}, ${spelling}) > 0`), " OR ")})`;

/** Thai has no capital letters. Changing only A to Z is much faster than changing É and Ж as well. */
const hasOtherCapitals = (word: Word) => [...word.join("")].some((c) => c > "\x7f" && c.toLowerCase() !== c.toUpperCase());

/** Is every word somewhere in these columns? `elsewhere` is a second place to look for a word. */
function containsAll(words: Word[], columns: Prisma.Sql, elsewhere?: (word: Word) => Prisma.Sql): Prisma.Sql {
  if (words.length === 0) return sql`true`;
  const all = sql`concat_ws(E'\n', ${columns})`;
  const lower = words.some(hasOtherCapitals) ? sql`lower(${all})` : sql`lower(${all} COLLATE "C")`;
  const text = sql`joined."text"`;
  const conditions = words.map((word) => (elsewhere ? sql`(${isIn(text, word)} OR ${elsewhere(word)})` : isIn(text, word)));
  // OFFSET 0 makes PostgreSQL put the text together once for each row, not once for each word.
  return sql`(SELECT ${join(conditions, " AND ")} FROM (SELECT ${lower} AS "text" OFFSET 0) joined)`;
}

/** All that match, in the order in which they are shown. Only the ids, because the number is shown too. */
async function matching(db: Db, query: Prisma.Sql): Promise<string[]> {
  return (await db.$queryRaw<{ id: string }[]>(query)).map((row) => row.id);
}

async function findTrips(db: Db, coupleSpaceId: string, words: Word[]): Promise<SearchResults["trips"]> {
  const ids = await matching(db, sql`
    SELECT t."id" FROM "Trip" t
    WHERE t."coupleSpaceId" = ${coupleSpaceId} AND ${containsAll(words, sql`t."title", t."description"`)}
    ORDER BY t."startDate" DESC NULLS LAST, t."createdAt" DESC, t."id" DESC`);
  const rows = await db.trip.findMany({
    where: { id: { in: ids.slice(0, MAX_SHOWN) }, coupleSpaceId },
    select: { ...summarySelect, description: true },
    orderBy: [...tripOrder],
  });
  return {
    total: ids.length,
    items: rows.map((row) => ({ ...toTripSummary(row), description: foundIn(row.title, row.description, words) })),
  };
}

async function findPlaces(db: Db, coupleSpaceId: string, words: Word[]): Promise<SearchResults["places"]> {
  const ids = await matching(db, sql`
    SELECT p."id" FROM "Place" p JOIN "Trip" t ON t."id" = p."tripId"
    WHERE t."coupleSpaceId" = ${coupleSpaceId} AND ${containsAll(words, sql`p."name", p."address", p."note"`)}
    ORDER BY p."createdAt" DESC, p."id" DESC`);
  const rows = await db.place.findMany({
    where: { id: { in: ids.slice(0, MAX_SHOWN) }, trip: { coupleSpaceId } },
    select: { ...placeSelect, trip: { select: { title: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  return { total: ids.length, items: rows.map((p) => ({ ...toPlaceDTO(p), tripTitle: p.trip.title })) };
}

async function findWishes(db: Db, coupleSpaceId: string, words: Word[]): Promise<SearchResults["wishes"]> {
  const ids = await matching(db, sql`
    SELECT w."id" FROM "Wish" w
    WHERE w."coupleSpaceId" = ${coupleSpaceId} AND ${containsAll(words, sql`w."name", w."address", w."note"`)}
    ORDER BY w."createdAt" DESC, w."id" DESC`);
  const items = await db.wish.findMany({
    where: { id: { in: ids.slice(0, MAX_SHOWN) }, coupleSpaceId },
    select: detailsSelect,
    orderBy: newestWishFirst,
  });
  return { total: ids.length, items };
}

async function findMemories(db: Db, coupleSpaceId: string, { words, tag, mood, cursor }: SearchQuery): Promise<SearchResults["memories"]> {
  const tagged = (names: Prisma.Sql) => sql`m."id" IN (
    SELECT link."A" FROM "Tag" g JOIN "_MemoryEntryToTag" link ON link."B" = g."id"
    WHERE g."coupleSpaceId" = ${coupleSpaceId} AND ${names})`;
  const sides = sql`(SELECT string_agg(s."content", E'\n') FROM "MemorySide" s WHERE s."memoryEntryId" = m."id")`;
  const ids = await matching(db, sql`
    SELECT m."id" FROM "MemoryEntry" m JOIN "Trip" t ON t."id" = m."tripId"
    WHERE t."coupleSpaceId" = ${coupleSpaceId}
      AND ${mood ? sql`m."mood" = ${mood}` : sql`true`}
      AND ${tag ? tagged(sql`g."name" = ${tag}`) : sql`true`}
      AND ${containsAll(words, sql`m."title", t."title", m."content", ${sides}`, (word) => tagged(isIn(sql`g."name"`, word)))}
    ORDER BY m."happenedAt" DESC, m."id" DESC`);
  // A cursor that is not among them (deleted, changed, of another book) starts from the beginning.
  const next = cursor ? ids.indexOf(cursor) + 1 : 0;
  const start = next < ids.length ? next : 0;
  const shown = ids.slice(start, start + PAGE_SIZE);
  const rows = await db.memoryEntry.findMany({
    where: { id: { in: shown }, trip: { coupleSpaceId } },
    select: memorySelect,
    orderBy: [{ happenedAt: "desc" }, { id: "desc" }],
  });
  return {
    total: ids.length,
    items: rows.map(toMemoryDTO).map((memory) => ({ ...memory, content: excerpt(memory.content, words), sides: sidesFound(memory, words) })),
    nextCursor: start + PAGE_SIZE < ids.length ? shown[shown.length - 1] : null,
    isFirstPage: start === 0,
  };
}

const NOTHING = { total: 0, items: [] };

export async function searchFor(db: Db, coupleSpaceId: string, query: SearchQuery): Promise<SearchResults> {
  const onlyMemories = Boolean(query.tag || query.mood);
  const [trips, places, wishes, memories] = await Promise.all([
    onlyMemories ? NOTHING : findTrips(db, coupleSpaceId, query.words),
    onlyMemories ? NOTHING : findPlaces(db, coupleSpaceId, query.words),
    onlyMemories ? NOTHING : findWishes(db, coupleSpaceId, query.words),
    findMemories(db, coupleSpaceId, query),
  ]);
  return { trips, places, wishes, memories };
}

/** The tags to choose from. No book needs more in a list, and any other tag is still found by typing it. */
const MAX_TAGS_LISTED = 500;

export async function listTagsFor(db: Db, coupleSpaceId: string): Promise<string[]> {
  const tags = await db.tag.findMany({ where: { coupleSpaceId }, select: { name: true }, orderBy: { name: "asc" }, take: MAX_TAGS_LISTED });
  return tags.map((tag) => tag.name);
}
