// The demo's whole "database": plain data plus pure functions. No React, no browser APIs,
// so it is unit-tested (tests/demo-data.test.ts). Shapes match the real app's DTOs
// (features/*/types.ts), which is what lets the demo reuse the real UI components.
import type { Person } from "@/features/auth/types";
import { inOrder } from "@/features/bookings/days";
import { MAX_BOOKINGS, type BookingDTO, type BookingInput, type BookingProblem } from "@/features/bookings/types";
import {
  MAX_BUDGET_ITEMS,
  MAX_PAYBACKS,
  type BudgetDTO,
  type BudgetItemDTO,
  type BudgetProblem,
  type PaybackDTO,
} from "@/features/budget/types";
import { toBook } from "@/features/book/layout";
import { MAX_BOOK_MEMORIES, MAX_BOOK_PHOTOS, type TripBook } from "@/features/book/types";
import { chooseMemories, tripDays, tripForMemory, yearWindows } from "@/features/dashboard/days";
import type { Dashboard, PastMemory } from "@/features/dashboard/types";
import { byNewest, byOldest } from "@/features/media/taken-at";
import type { Hearts, MediaDTO, MediaWithTrip, StillToTidy, TidyDTO } from "@/features/media/types";
import type { MemoryDTO, Mood } from "@/features/memories/types";
import { MAX_PACKING_ITEMS, type PackingItemDTO, type PackingListDTO, type PackingProblem } from "@/features/packing/types";
import type { PlaceDTO, PlaceWithTrip } from "@/features/places/types";
import { addDays, isTripDay, movedBy } from "@/features/plan/days";
import { MAX_PLAN_ITEMS, type PlanItemDTO, type PlanItemInput, type PlanProblem } from "@/features/plan/types";
import { excerpt, foundIn, hasWords, sidesFound } from "@/features/search/text";
import type { SearchQuery, SearchResults } from "@/features/search/types";
import type { TripDetail, TripSummary } from "@/features/trips/types";
import { toYearBook } from "@/features/years/book";
import type { YearBook, YearDTO } from "@/features/years/types";
import { arrangeYear, choose, lookBack, tripsIn, withPhotos, yearsWithSomething, yearToLookBackOn, type Dated, type DatedMemory } from "@/features/years/year";
import { sharedFirst } from "@/features/wishes/order";
import { MAX_WISHES, type WishDTO, type WishProblem } from "@/features/wishes/types";
import type { BinRec, Lists } from "./bin";

export type TripRec = {
  id: string;
  title: string;
  description: string | null;
  startDate: string | null; // "YYYY-MM-DD"
  endDate: string | null;
  coverMediaId: string | null;
  /** What 100 yen cost, in satang. Null: not set. */
  satangPer100Yen: number | null;
  createdAt: string;
};
export type PlaceRec = Omit<PlaceDTO, "tripId"> & { tripId: string; createdAt: string };
export type MemoryRec = {
  id: string;
  tripId: string;
  title: string;
  content: string;
  happenedAt: string; // ISO datetime, floating (read as UTC)
  mood: Mood | null;
  tags: string[];
  /** Null: from before the app kept it. */
  authorId: string | null;
  sides: { userId: string; heart: boolean; content: string | null }[];
  createdAt: string;
};
/** `lovedBy`: the ids of those who gave it a heart. */
export type MediaRec = MediaDTO & { lovedBy: string[] };
export type PlanItemRec = Omit<PlanItemDTO, "place"> & { placeId: string | null; createdAt: string };
/** Without pictures of tickets: this browser has no room for them, and nobody should put a real ticket into a demo. */
export type BookingRec = Omit<BookingDTO, "tickets"> & { createdAt: string };
export type PackingItemRec = PackingItemDTO & { createdAt: string };
export type BudgetItemRec = BudgetItemDTO & { createdAt: string };
export type PaybackRec = PaybackDTO & { tripId: string; createdAt: string };
export type WishRec = PlaceInput & { id: string; addedById: string; hearts: string[]; createdAt: string };

export type DemoState = {
  version: typeof STATE_VERSION;
  trips: TripRec[];
  places: PlaceRec[];
  memories: MemoryRec[];
  media: MediaRec[];
  plan: PlanItemRec[];
  bookings: BookingRec[];
  packing: PackingItemRec[];
  budget: BudgetItemRec[];
  paybacks: PaybackRec[];
  wishes: WishRec[];
  /** What was deleted, the newest first. */
  bin: BinRec[];
};

// 3: the trip planner, 4: photos have a date, memories an author and a second side, 5: who paid what, the wish list,
// 6: the bin, bookings, hearts on photos
export const STATE_VERSION = 6 as const;
export const emptyState = (): DemoState => ({
  version: STATE_VERSION, trips: [], places: [], memories: [], media: [], plan: [], bookings: [], packing: [], budget: [], paybacks: [], wishes: [], bin: [],
});

/** The two people of the demo's book. The first one is the person who looks at it. */
export const DEMO_PEOPLE: Person[] = [{ id: "alex", name: "Alex" }, { id: "sam", name: "Sam" }];
const ME = DEMO_PEOPLE[0].id;

// ---- small helpers ----------------------------------------------------------

const byDesc = <T,>(key: (x: T) => string) => (a: T, b: T) => (key(a) < key(b) ? 1 : key(a) > key(b) ? -1 : 0);

const thumbOf = (m: MediaRec) => m.thumbUrl;

// ---- reading ----------------------------------------------------------------

function summary(s: DemoState, t: TripRec): TripSummary {
  const cover = t.coverMediaId ? s.media.find((m) => m.id === t.coverMediaId) : undefined;
  return {
    id: t.id,
    title: t.title,
    startDate: t.startDate,
    endDate: t.endDate,
    placeCount: s.places.filter((p) => p.tripId === t.id).length,
    memoryCount: s.memories.filter((m) => m.tripId === t.id).length,
    coverThumbUrl: cover ? thumbOf(cover) : null,
  };
}

/** Newest trips first; trips without a start date go last (same rule as the real app). */
function sortedTrips(s: DemoState): TripRec[] {
  return [...s.trips].sort((a, b) => {
    if (a.startDate && !b.startDate) return -1;
    if (!a.startDate && b.startDate) return 1;
    return byDesc<TripRec>((x) => `${x.startDate ?? ""}|${x.createdAt}|${x.id}`)(a, b);
  });
}

export const listTrips = (s: DemoState): TripSummary[] => sortedTrips(s).map((t) => summary(s, t));

function memoryDto(s: DemoState, m: MemoryRec): MemoryDTO {
  return {
    id: m.id,
    tripId: m.tripId,
    tripTitle: s.trips.find((t) => t.id === m.tripId)?.title ?? "",
    title: m.title,
    content: m.content,
    happenedAt: m.happenedAt,
    mood: m.mood,
    tags: m.tags,
    author: DEMO_PEOPLE.find((p) => p.id === m.authorId) ?? null,
    sides: m.sides.map((side) => ({ ...side, name: DEMO_PEOPLE.find((p) => p.id === side.userId)?.name ?? "" })),
    media: s.media.filter((x) => x.memoryId === m.id).sort(byOldest),
  };
}

const placeDto = (p: PlaceRec): PlaceDTO => ({
  id: p.id,
  tripId: p.tripId,
  name: p.name,
  address: p.address,
  note: p.note,
  latitude: p.latitude,
  longitude: p.longitude,
});

export function getTrip(s: DemoState, id: string): TripDetail | null {
  const t = s.trips.find((x) => x.id === id);
  if (!t) return null;
  return {
    ...summary(s, t),
    description: t.description,
    places: s.places
      .filter((p) => p.tripId === id)
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))
      .map(placeDto),
    memories: s.memories
      .filter((m) => m.tripId === id)
      .sort(byDesc((m) => m.happenedAt))
      .map((m) => memoryDto(s, m)),
    media: s.media.filter((m) => m.tripId === id).sort(byNewest),
  };
}

export function getTripBook(s: DemoState, id: string, hearts?: Hearts): TripBook | null {
  const trip = getTrip(s, id);
  if (!trip) return null;
  return toBook({
    ...trip,
    people: DEMO_PEOPLE.map((p) => p.name),
    cover: trip.media.find((m) => m.thumbUrl === trip.coverThumbUrl) ?? null,
    memories: trip.memories.toReversed(),
    media: s.media.filter((m) => m.tripId === id && hasHearts(m, hearts)).sort(byOldest),
  });
}

export const listMemories = (s: DemoState): MemoryDTO[] =>
  [...s.memories].sort(byDesc((m) => m.happenedAt)).map((m) => memoryDto(s, m));

export function getMemory(s: DemoState, id: string): MemoryDTO | null {
  const m = s.memories.find((x) => x.id === id);
  return m ? memoryDto(s, m) : null;
}

export const listPlaces = (s: DemoState): PlaceWithTrip[] =>
  [...s.places].sort(byDesc((p) => p.createdAt)).map((p) => ({
    ...placeDto(p),
    tripTitle: s.trips.find((t) => t.id === p.tripId)?.title ?? "",
  }));

const person = (id: string) => DEMO_PEOPLE.find((p) => p.id === id);

/** First what both want, then the newest, as in the real app. */
export const listWishes = (s: DemoState): WishDTO[] =>
  sharedFirst(
    [...s.wishes].sort(byDesc((w) => `${w.createdAt}|${w.id}`)).map(({ addedById, hearts, id, name, address, note, latitude, longitude }) => ({
      id, name, address, note, latitude, longitude,
      addedBy: person(addedById) ?? null,
      hearts: hearts.flatMap((by) => person(by) ?? []),
    })),
  );

export const getWish = (s: DemoState, id: string): WishDTO | null => listWishes(s).find((w) => w.id === id) ?? null;

export const listTags = (s: DemoState): string[] => [...new Set(s.memories.flatMap((m) => m.tags))].sort();

/** The same rules as the real app, but everything on one page: this browser holds no thousands of memories. */
export function search(s: DemoState, { words, tag, mood }: SearchQuery): SearchResults {
  const all = <T,>(items: T[]) => ({ total: items.length, items });
  const onlyMemories = Boolean(tag || mood);
  const trips = sortedTrips(s).filter((t) => !onlyMemories && hasWords([t.title, t.description], words));
  const places = listPlaces(s).filter((p) => !onlyMemories && hasWords([p.name, p.address, p.note], words));
  const wishes = listWishes(s).filter((w) => !onlyMemories && hasWords([w.name, w.address, w.note], words));
  const memories = listMemories(s)
    .filter((m) => (!tag || m.tags.includes(tag)) && (!mood || m.mood === mood))
    .filter((m) => hasWords([m.title, m.tripTitle, m.content, ...m.tags, ...m.sides.map((side) => side.content)], words))
    .map((m) => ({ ...m, content: excerpt(m.content, words), sides: sidesFound(m, words) }));
  return {
    trips: all(trips.map((t) => ({ ...summary(s, t), description: foundIn(t.title, t.description, words) }))),
    places: all(places),
    wishes: all(wishes),
    memories: { ...all(memories), nextCursor: null, isFirstPage: true },
  };
}

const mediaWithTrip = (s: DemoState, m: MediaRec): MediaWithTrip => ({
  ...m,
  tripTitle: s.trips.find((t) => t.id === m.tripId)?.title ?? "",
  hearts: DEMO_PEOPLE.filter(({ id }) => m.lovedBy.includes(id)),
});

/** What `withHearts` asks the database for. */
function hasHearts({ lovedBy }: MediaRec, hearts: Hearts | undefined): boolean {
  return !hearts || { mine: lovedBy.includes(ME), any: lovedBy.length > 0, both: lovedBy.length === DEMO_PEOPLE.length }[hearts];
}

export function listMedia(s: DemoState, tripId?: string, hearts?: Hearts): MediaWithTrip[] {
  return s.media
    .filter((m) => (!tripId || m.tripId === tripId) && hasHearts(m, hearts))
    .sort(byNewest)
    .map((m) => mediaWithTrip(s, m));
}

export function getMedia(s: DemoState, id: string): MediaWithTrip | null {
  const m = s.media.find((x) => x.id === id);
  return m ? mediaWithTrip(s, m) : null;
}

/** As in the real app, but on one page, and nobody else tidies at the same moment. */
export function getTidy(s: DemoState, tripId: string, only?: StillToTidy): TidyDTO {
  const all = s.media.filter((m) => m.tripId === tripId).sort(byNewest);
  const lists = { all, loose: all.filter((m) => !m.memoryId), undated: all.filter((m) => !m.takenAt) };
  return {
    photos: lists[only ?? "all"].map((m) => ({ ...m, loved: m.lovedBy.includes(ME) })),
    nextCursor: null,
    counts: { all: all.length, loose: lists.loose.length, undated: lists.undated.length },
    memories: s.memories.filter((m) => m.tripId === tripId).sort(byDesc((m) => m.happenedAt)),
  };
}

export function getPackingList(s: DemoState, tripId: string): PackingListDTO | null {
  if (!s.trips.some((t) => t.id === tripId)) return null;
  return { items: s.packing.filter((x) => x.tripId === tripId), people: DEMO_PEOPLE };
}

export function getBudget(s: DemoState, tripId: string): BudgetDTO | null {
  const trip = s.trips.find((t) => t.id === tripId);
  if (!trip) return null;
  const inTrip = (x: { tripId: string }) => x.tripId === tripId;
  return {
    items: s.budget.filter(inTrip),
    paybacks: s.paybacks.filter(inTrip),
    satangPer100Yen: trip.satangPer100Yen,
    people: DEMO_PEOPLE,
  };
}

/** What the real app reads of every memory and photo of a year. */
function datedIn(s: DemoState, year: number, hearts?: Hearts): { memories: DatedMemory[]; photos: Dated[] } {
  return {
    memories: s.memories
      .map(({ id, tripId, title, happenedAt, sides }) => ({ id, tripId, title, at: happenedAt, hearts: sides.filter((side) => side.heart).length }))
      .filter(({ at }) => at.startsWith(`${year}-`))
      .sort((a, b) => (a.at < b.at ? -1 : 1)),
    photos: s.media
      .filter((m) => m.takenAt?.startsWith(`${year}-`) && hasHearts(m, hearts))
      .sort(byOldest)
      .map(({ id, tripId, takenAt, memoryId, lovedBy }) => ({ id, tripId, at: takenAt!, hearts: lovedBy.length, isLoose: memoryId === null })),
  };
}

export function getYear(s: DemoState, year: number, today: string): YearDTO {
  const trips = sortedTrips(s);
  const undated = new Map(trips.map(({ id }) => [id, s.media.filter((m) => m.tripId === id && !m.takenAt).length]));
  return withPhotos(arrangeYear({ year, today, trips, ...datedIn(s, year), undated }), listMedia(s));
}

export function listYears(s: DemoState, today: string): number[] {
  const times = [...s.memories.map((m) => m.happenedAt), ...s.media.flatMap((m) => m.takenAt ?? [])];
  return yearsWithSomething(s.trips, times.map((time) => Number(time.slice(0, 4))), today);
}

export function getYearBook(s: DemoState, year: number, today: string, hearts?: Hearts): YearBook {
  const dated = datedIn(s, year, hearts);
  const memories = new Set(choose(dated.memories, MAX_BOOK_MEMORIES).map(({ id }) => id));
  const photos = new Set(choose(dated.photos, MAX_BOOK_PHOTOS).map(({ id }) => id));
  return toYearBook({
    year,
    people: DEMO_PEOPLE.map((p) => p.name),
    trips: tripsIn(year, s.trips, today, [...dated.memories, ...dated.photos]).map((id) => {
      const trip = s.trips.find((t) => t.id === id)!;
      return { ...trip, cover: s.media.find((m) => m.id === trip.coverMediaId) ?? null };
    }),
    memories: listMemories(s).filter((m) => memories.has(m.id)).toReversed(),
    media: s.media.filter((m) => photos.has(m.id)).sort(byOldest),
    photoCount: dated.photos.length,
    missing: { memories: dated.memories.length - memories.size, photos: dated.photos.length - photos.size },
  });
}

/** The memories near today in earlier years: what the real app asks its database for. */
function pastMemories(s: DemoState, today: string): PastMemory[] {
  const windows = yearWindows(today);
  return listMemories(s).flatMap(({ media: [photo = null], ...m }) =>
    windows
      .filter((w) => m.happenedAt >= w.from && m.happenedAt < w.to)
      .map((w) => ({ ...m, photo, yearsAgo: w.yearsAgo, onTheDay: m.happenedAt >= w.dayFrom && m.happenedAt < w.dayTo })),
  );
}

export function dashboard(s: DemoState, today: string): Dashboard {
  const trips = listTrips(s);
  const yearToLookBack = yearToLookBackOn(today);
  const dated = yearToLookBack === null ? [] : Object.values(datedIn(s, yearToLookBack)).flat();
  return {
    latestTrips: trips.slice(0, 3),
    recentMemories: listMemories(s).slice(0, 5),
    counts: { trips: s.trips.length, places: s.places.length, memories: s.memories.length },
    tripDays: tripDays(trips, today),
    memoryTripId: tripForMemory(trips, today)?.id ?? null,
    memoryDay: chooseMemories(pastMemories(s, today)),
    lookBack: lookBack(trips, today, dated.length > 0),
  };
}

// ---- writing (each returns a NEW state; the input is never changed) -----------

export type TripInput = {
  title: string;
  description: string | null;
  startDate: Date | null;
  endDate: Date | null;
};
export type PlaceInput = {
  name: string;
  address: string | null;
  note: string | null;
  latitude: number | null;
  longitude: number | null;
};
export type MemoryInput = {
  title: string;
  content: string;
  happenedAt: Date;
  mood: Mood | null;
  tags: string[];
};

const dateOnly = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
export type Stamp = { id: string; now: string };

export function createTrip(s: DemoState, input: TripInput, { id, now }: Stamp): DemoState {
  const trip: TripRec = {
    id,
    title: input.title,
    description: input.description,
    startDate: dateOnly(input.startDate),
    endDate: dateOnly(input.endDate),
    coverMediaId: null,
    satangPer100Yen: null,
    createdAt: now,
  };
  return { ...s, trips: [...s.trips, trip] };
}

/** When the whole trip moves, its plan moves with it. Its bookings do not. */
export function updateTrip(s: DemoState, id: string, input: TripInput): DemoState | null {
  const trip = s.trips.find((t) => t.id === id);
  if (!trip) return null;
  const dates = { startDate: dateOnly(input.startDate), endDate: dateOnly(input.endDate) };
  const days = movedBy(trip, dates);
  return {
    ...s,
    trips: s.trips.map((t) => (t.id === id ? { ...t, title: input.title, description: input.description, ...dates } : t)),
    plan: s.plan.map((x) => (x.tripId === id && x.day ? { ...x, day: addDays(x.day, days) } : x)),
  };
}

export function createPlace(s: DemoState, tripId: string, input: PlaceInput, { id, now }: Stamp): DemoState | null {
  if (!s.trips.some((t) => t.id === tripId)) return null;
  return { ...s, places: [...s.places, { id, tripId, createdAt: now, ...input }] };
}

export function updatePlace(s: DemoState, id: string, input: PlaceInput): { state: DemoState; tripId: string } | null {
  const place = s.places.find((p) => p.id === id);
  if (!place) return null;
  return { state: { ...s, places: s.places.map((p) => (p.id === id ? { ...p, ...input } : p)) }, tripId: place.tripId };
}

export function deletePlace(s: DemoState, id: string): { state: DemoState; tripId: string | null } {
  const place = s.places.find((p) => p.id === id);
  return {
    state: {
      ...s,
      places: s.places.filter((p) => p.id !== id),
      plan: s.plan.map((x) => (x.placeId === id ? { ...x, placeId: null } : x)), // the plan stays
    },
    tripId: place?.tripId ?? null,
  };
}

export function createMemory(s: DemoState, tripId: string, input: MemoryInput, { id, now }: Stamp): DemoState | null {
  if (!s.trips.some((t) => t.id === tripId)) return null;
  const memory: MemoryRec = {
    id,
    tripId,
    title: input.title,
    content: input.content,
    happenedAt: input.happenedAt.toISOString(),
    mood: input.mood,
    tags: input.tags,
    authorId: DEMO_PEOPLE[0].id,
    sides: [],
    createdAt: now,
  };
  return { ...s, memories: [...s.memories, memory] };
}

export function updateMemory(s: DemoState, id: string, input: MemoryInput): { state: DemoState; tripId: string } | null {
  const memory = s.memories.find((m) => m.id === id);
  if (!memory) return null;
  const next: MemoryRec = {
    ...memory,
    title: input.title,
    content: input.content,
    happenedAt: input.happenedAt.toISOString(),
    mood: input.mood,
    tags: input.tags,
  };
  return { state: { ...s, memories: s.memories.map((m) => (m.id === id ? next : m)) }, tripId: memory.tripId };
}

/** One's own side of a memory somebody else wrote (the same rules as `changeSideFor`). */
export function changeSide(s: DemoState, id: string, change: { heart: boolean } | { content: string | null }): DemoState | null {
  const memory = s.memories.find((m) => m.id === id);
  if (!memory || memory.authorId === ME) return null;
  const old = memory.sides.find((side) => side.userId === ME) ?? { userId: ME, heart: false, content: null };
  const mine = { ...old, ...change };
  const sides = [...memory.sides.filter((side) => side !== old), ...(mine.heart || mine.content !== null ? [mine] : [])];
  return { ...s, memories: s.memories.map((m) => (m.id === id ? { ...m, sides } : m)) };
}

export function addMedia(s: DemoState, media: MediaRec): DemoState | null {
  if (!s.trips.some((t) => t.id === media.tripId)) return null;
  const memory = media.memoryId ? s.memories.find((m) => m.id === media.memoryId) : undefined;
  if (media.memoryId && memory?.tripId !== media.tripId) return null; // a photo can only join a memory of its own trip
  return { ...s, media: [...s.media, { ...media, takenAt: media.takenAt ?? dayOfMemory(memory) }] };
}

/** A photo without a date in a memory is from the day of that memory. */
const dayOfMemory = (memory: MemoryRec | undefined) => (memory ? `${memory.happenedAt.slice(0, 10)}T00:00:00.000Z` : null);

/** `day` null: not known. The time of the day stays, as in the real app. */
export function setPhotoDay(s: DemoState, ids: string[], day: Date | null): DemoState | null {
  if (!s.media.some((m) => ids.includes(m.id))) return null;
  const from = (m: MediaRec) => (day ? `${day.toISOString().slice(0, 10)}${m.takenAt?.slice(10) ?? "T00:00:00.000Z"}` : null);
  return { ...s, media: s.media.map((m) => (ids.includes(m.id) ? { ...m, takenAt: from(m) } : m)) };
}

/** One's own hearts, on one photo or on many. */
export function setPhotoHearts(s: DemoState, ids: string[], on: boolean): DemoState | null {
  if (!s.media.some((m) => ids.includes(m.id))) return null;
  const lovedBy = (m: MediaRec) => [...m.lovedBy.filter((by) => by !== ME), ...(on ? [ME] : [])];
  return { ...s, media: s.media.map((m) => (ids.includes(m.id) ? { ...m, lovedBy: lovedBy(m) } : m)) };
}

// ---- many photos of one trip at once (the same rules as features/media/tidy.ts) ----

/** `memoryId` null takes them out of theirs. */
export function putIntoMemory(s: DemoState, tripId: string, ids: string[], memoryId: string | null): DemoState | null {
  const memory = s.memories.find((m) => m.id === memoryId && m.tripId === tripId);
  const isTicked = (m: MediaRec) => m.tripId === tripId && ids.includes(m.id);
  if ((memoryId && !memory) || !s.media.some(isTicked)) return null;
  const moved = (m: MediaRec) => ({ ...m, memoryId, takenAt: m.takenAt ?? dayOfMemory(memory) });
  return { ...s, media: s.media.map((m) => (isTicked(m) ? moved(m) : m)) };
}

export function writeMemoryWith(s: DemoState, tripId: string, ids: string[], input: MemoryInput, stamp: Stamp): DemoState | null {
  const next = createMemory(s, tripId, input, stamp);
  return next && putIntoMemory(next, tripId, ids, stamp.id);
}

/** `mediaId` null removes the cover. The photo must belong to that trip. */
export function setCover(s: DemoState, tripId: string, mediaId: string | null): DemoState | null {
  if (!s.trips.some((t) => t.id === tripId)) return null;
  if (mediaId && !s.media.some((m) => m.id === mediaId && m.tripId === tripId)) return null;
  return { ...s, trips: s.trips.map((t) => (t.id === tripId ? { ...t, coverMediaId: mediaId } : t)) };
}

// ---- the wish list (the same rules as features/wishes/core.ts) ------------------

/** The new state, or why it can not be saved. Whoever writes a wish down wants to go there. */
export function createWish(s: DemoState, input: PlaceInput, { id, now }: Stamp): DemoState | WishProblem {
  if (s.wishes.length >= MAX_WISHES) return "wishes.full";
  return { ...s, wishes: [...s.wishes, { ...input, id, addedById: ME, hearts: [ME], createdAt: now }] };
}

export function updateWish(s: DemoState, id: string, input: PlaceInput): DemoState | WishProblem {
  if (!s.wishes.some((w) => w.id === id)) return "wishes.gone";
  return { ...s, wishes: s.wishes.map((w) => (w.id === id ? { ...w, ...input } : w)) };
}

export function setWishHeart(s: DemoState, id: string, on: boolean): DemoState | WishProblem {
  const wish = s.wishes.find((w) => w.id === id);
  if (!wish) return "wishes.gone";
  const hearts = [...wish.hearts.filter((by) => by !== ME), ...(on ? [ME] : [])];
  return { ...s, wishes: s.wishes.map((w) => (w === wish ? { ...w, hearts } : w)) };
}

/** The wish becomes a place of the trip, under the same id. */
export function takeWish(s: DemoState, id: string, tripId: string, now: string): DemoState | WishProblem {
  if (!s.trips.some((t) => t.id === tripId)) return "wishes.noTrip";
  const wish = s.wishes.find((w) => w.id === id);
  if (!wish) return "wishes.gone";
  const { name, address, note, latitude, longitude } = wish;
  const place = { id, tripId, name, address, note, latitude, longitude, createdAt: now };
  return { ...deleteWish(s, id), places: [...s.places, place] };
}

export const deleteWish = (s: DemoState, id: string): DemoState => ({ ...s, wishes: s.wishes.filter((w) => w.id !== id) });

// ---- the plan for each day (the same rules as features/plan/core.ts) -----------

/** In the order they were added: `arrangePlan` puts them on their days. */
export function listPlan(s: DemoState, tripId: string): PlanItemDTO[] {
  return s.plan
    .filter((x) => x.tripId === tripId)
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0))
    .map(({ placeId, id, day, startsAt, title, note }) => {
      const place = s.places.find((p) => p.id === placeId);
      return { id, tripId, day, startsAt, title, note, place: place ? placeDto(place) : null };
    });
}

/** Gets everything ready for a line, or says why it can not be saved. A wish it names becomes a place of the trip. */
function forPlan(s: DemoState, trip: TripRec, input: PlanItemInput, now: string, keptDay: string | null = null): DemoState | PlanProblem {
  if (input.day && input.day !== keptDay && !isTripDay(trip, input.day)) return "plan.noSuchDay";
  if (!input.placeId || s.places.some((p) => p.id === input.placeId && p.tripId === trip.id)) return s;
  const next = takeWish(s, input.placeId, trip.id, now);
  return typeof next === "string" ? "plan.noSuchPlace" : next;
}

/** The new state, or why the line can not be saved. */
export function createPlanItem(s: DemoState, tripId: string, input: PlanItemInput, { id, now }: Stamp): DemoState | PlanProblem {
  const trip = s.trips.find((t) => t.id === tripId);
  if (!trip) return "errors.notFound";
  if (s.plan.filter((x) => x.tripId === tripId).length >= MAX_PLAN_ITEMS) return "plan.full";
  const next = forPlan(s, trip, input, now);
  return typeof next === "string" ? next : { ...next, plan: [...s.plan, { ...input, id, tripId, createdAt: now }] };
}

export function updatePlanItem(s: DemoState, id: string, input: PlanItemInput, now: string): DemoState | PlanProblem {
  const item = s.plan.find((x) => x.id === id);
  const trip = s.trips.find((t) => t.id === item?.tripId);
  if (!item || !trip) return "errors.notFound";
  const next = forPlan(s, trip, input, now, item.day);
  return typeof next === "string" ? next : { ...next, plan: s.plan.map((x) => (x.id === id ? { ...x, ...input } : x)) };
}

export const deletePlanItem = (s: DemoState, id: string): DemoState => ({ ...s, plan: s.plan.filter((x) => x.id !== id) });

// ---- bookings (the same rules as features/bookings/core.ts) ----------------------

/** In the order in which they happen. */
export const listBookings = (s: DemoState, tripId: string): BookingDTO[] =>
  s.bookings.filter((b) => b.tripId === tripId).map((b) => ({ ...b, tickets: [] })).sort(inOrder);

/** The new state, or why it can not be saved. */
export function createBooking(s: DemoState, tripId: string, input: BookingInput, { id, now }: Stamp): DemoState | BookingProblem {
  if (!s.trips.some((t) => t.id === tripId)) return "errors.notFound";
  if (s.bookings.filter((b) => b.tripId === tripId).length >= MAX_BOOKINGS) return "bookings.full";
  return { ...s, bookings: [...s.bookings, { ...input, id, tripId, createdAt: now }] };
}

export function updateBooking(s: DemoState, id: string, input: BookingInput): { state: DemoState; tripId: string } | null {
  const booking = s.bookings.find((b) => b.id === id);
  if (!booking) return null;
  return { state: { ...s, bookings: s.bookings.map((b) => (b === booking ? { ...b, ...input } : b)) }, tripId: booking.tripId };
}

// ---- the packing list and the budget (the same rules as features/packing/core.ts and features/budget/core.ts) ----

const isInBook = (personId: string | null) => personId === null || DEMO_PEOPLE.some((person) => person.id === personId);

export function addPackingItems(
  s: DemoState,
  { tripId, names, carrierId }: { tripId: string; names: string[]; carrierId: string | null },
  { id, now }: Stamp,
): DemoState | PackingProblem {
  const list = getPackingList(s, tripId);
  if (!list) return "notFound";
  if (!isInBook(carrierId)) return "noPerson";
  if (list.items.length + names.length > MAX_PACKING_ITEMS) return "full";
  const added = names.map((name, i) => ({ id: `${id}-${i}`, tripId, name, carrierId, packed: false, createdAt: now }));
  return { ...s, packing: [...s.packing, ...added] };
}

/** Only fills an empty list; any other one stays as it is. */
export function addStarterList(s: DemoState, tripId: string, names: string[], stamp: Stamp): DemoState | PackingProblem {
  if (getPackingList(s, tripId)?.items.length) return s;
  return addPackingItems(s, { tripId, names, carrierId: null }, stamp);
}

/** Changes what `change` names in one line, and nothing else. */
export function updatePackingItem(
  s: DemoState,
  id: string,
  change: Partial<Pick<PackingItemDTO, "name" | "carrierId" | "packed">>,
): DemoState | PackingProblem {
  if (!isInBook(change.carrierId ?? null)) return "noPerson";
  if (!s.packing.some((x) => x.id === id)) return "notFound";
  return { ...s, packing: s.packing.map((x) => (x.id === id ? { ...x, ...change } : x)) };
}

export const deletePackingItem = (s: DemoState, id: string): DemoState => ({ ...s, packing: s.packing.filter((x) => x.id !== id) });

export type BudgetItemInput = Omit<BudgetItemDTO, "id" | "tripId">;

export function addBudgetItem(
  s: DemoState,
  tripId: string,
  input: BudgetItemInput,
  { id, now }: Stamp,
): DemoState | BudgetProblem {
  const budget = getBudget(s, tripId);
  if (!budget) return "notFound";
  if (!isInBook(input.paidById) || !isInBook(input.paidForId)) return "noPerson";
  if (budget.items.length >= MAX_BUDGET_ITEMS) return "full";
  return { ...s, budget: [...s.budget, { id, tripId, createdAt: now, ...input }] };
}

export function updateBudgetItem(s: DemoState, id: string, input: BudgetItemInput): DemoState | BudgetProblem {
  if (!s.budget.some((x) => x.id === id)) return "notFound";
  if (!isInBook(input.paidById) || !isInBook(input.paidForId)) return "noPerson";
  return { ...s, budget: s.budget.map((x) => (x.id === id ? { ...x, ...input } : x)) };
}

export const deleteBudgetItem = (s: DemoState, id: string): DemoState => ({ ...s, budget: s.budget.filter((x) => x.id !== id) });

export function addPayback(
  s: DemoState,
  tripId: string,
  input: Omit<PaybackDTO, "id">,
  { id, now }: Stamp,
): DemoState | BudgetProblem {
  const budget = getBudget(s, tripId);
  if (!budget) return "notFound";
  if (!isInBook(input.fromId)) return "noPerson";
  if (budget.paybacks.length >= MAX_PAYBACKS) return "paybacksFull";
  return { ...s, paybacks: [...s.paybacks, { id, tripId, createdAt: now, ...input }] };
}

export const deletePayback = (s: DemoState, id: string): DemoState => ({ ...s, paybacks: s.paybacks.filter((x) => x.id !== id) });

/** `satangPer100Yen` null: no rate any more. */
export function setRate(s: DemoState, tripId: string, satangPer100Yen: number | null): DemoState | "notFound" {
  if (!s.trips.some((t) => t.id === tripId)) return "notFound";
  return { ...s, trips: s.trips.map((t) => (t.id === tripId ? { ...t, satangPer100Yen } : t)) };
}

// ---- loading from storage ----------------------------------------------------

const isArr = Array.isArray;
// A picture is either an uploaded one (data URL) or one of the bundled sample photos: an absolute
// path such as "/Project-Web-Japan/photos/m-kyoto-1.jpg". No dots or "..", no other host.
const isImageUrl = (v: unknown) =>
  typeof v === "string" &&
  (/^data:image\/(svg\+xml|jpeg|png|webp)[;,]/.test(v) || /^\/(?:[\w-]+\/)*photos\/[a-z0-9-]+\.jpg$/.test(v));

/** What somebody has written in an older version stays. Version 2 had no planner yet, version 3 neither dates of photos
 *  nor a second side of a memory, version 4 did not know who paid and had no wish list, and version 5 had neither a
 *  bin nor bookings nor hearts on photos. */
function upgraded(raw: object): Partial<DemoState> {
  let s = raw as Partial<Omit<DemoState, "version">> & { version?: number };
  if (s.version === 2 && isArr(s.trips)) {
    s = { ...s, version: 3, trips: s.trips.map((t) => ({ ...t, satangPer100Yen: null })), plan: [], packing: [], budget: [] };
  }
  if (s.version === 3 && isArr(s.media) && isArr(s.memories)) {
    const { media, memories } = s;
    s = {
      ...s,
      version: 4,
      memories: memories.map((m) => ({ ...m, authorId: null, sides: [] })),
      media: media.map((m) => ({ ...m, takenAt: dayOfMemory(memories.find((x) => x.id === m.memoryId)) })),
    };
  }
  if (s.version === 4 && isArr(s.budget)) {
    s = { ...s, version: 5, budget: s.budget.map((x) => ({ ...x, paidById: null, paidForId: null })), paybacks: [], wishes: [] };
  }
  if (s.version === 5 && isArr(s.media)) {
    s = { ...s, version: STATE_VERSION, bookings: [], bin: [], media: s.media.map((m) => ({ ...m, lovedBy: [] })) };
  }
  return s as Partial<DemoState>;
}

/** A trip and what belongs to it, in the book as well as in the bin. */
function areLists<T extends Partial<Lists>>(s: T | undefined): s is T & Lists {
  if (!s || !isArr(s.trips) || !isArr(s.places) || !isArr(s.memories) || !isArr(s.media)) return false;
  return (
    s.trips.every((t) => t && typeof t.id === "string" && typeof t.title === "string") &&
    s.places.every((p) => p && typeof p.id === "string" && typeof p.tripId === "string") &&
    s.memories.every(
      (m) => m && typeof m.id === "string" && typeof m.tripId === "string" && isArr(m.tags) && isArr(m.sides) && typeof m.happenedAt === "string",
    ) &&
    s.media.every((m) => m && typeof m.id === "string" && isArr(m.lovedBy) && isImageUrl(m.thumbUrl) && isImageUrl(m.fullUrl)) &&
    [s.plan, s.bookings, s.packing, s.budget, s.paybacks].every(
      (list) => isArr(list) && list.every((x) => x && typeof x.id === "string" && typeof x.tripId === "string"),
    )
  );
}

function isBinEntry(x: Partial<BinRec> | null): boolean {
  if (!x || typeof x.id !== "string" || typeof x.tripId !== "string" || Number.isNaN(Date.parse(x.deletedAt ?? ""))) return false;
  if (!isArr(x.photoIds) || !areLists(x.held)) return false;
  const { trips, memories, bookings } = x.held;
  const main = { trip: trips.length, memory: memories.length, booking: bookings.length, photos: 1 };
  return x.kind !== undefined && main[x.kind] === 1;
}

/** Accepts saved data only if it looks right. Anything else (older version, hand-edited,
 *  corrupted) returns null and the caller starts again from the sample data. */
export function parseState(raw: unknown): DemoState | null {
  if (!raw || typeof raw !== "object") return null;
  const s = upgraded(raw);
  if (s.version !== STATE_VERSION || !areLists(s)) return null;
  if (!isArr(s.wishes) || !s.wishes.every((w) => w && typeof w.id === "string" && typeof w.name === "string" && isArr(w.hearts))) {
    return null;
  }
  return isArr(s.bin) && s.bin.every(isBinEntry) ? (s as DemoState) : null;
}
