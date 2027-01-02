// The bin of the demo: the same rules as features/bin/core.ts. Pure, like data.ts.
import { BIN_DAYS, type BinEntryDTO, type BinKind, type BinProblem } from "@/features/bin/types";
import { byOldest } from "@/features/media/taken-at";
import type { DemoState, MediaRec, Stamp } from "./data";

// The lists in which a trip, or something of a trip, has its rows.
const LISTS = ["trips", "places", "memories", "media", "plan", "bookings", "packing", "budget", "paybacks"] as const;
export type Lists = Pick<DemoState, (typeof LISTS)[number]>;
type Row = { id: string; tripId?: string };

/** One deletion. */
export type BinRec = {
  id: string;
  kind: BinKind;
  tripId: string;
  deletedAt: string;
  /** What it took out of the lists, just as it was. */
  held: Lists;
  /** Of a memory: its photos, which stay in the trip. */
  photoIds: string[];
  /** The one of the photos that was the cover of the trip. */
  coverId: string | null;
};

const DAY_MS = 24 * 60 * 60_000;
const msLeft = (entry: BinRec, now: string) => Date.parse(entry.deletedAt) + BIN_DAYS * DAY_MS - Date.parse(now);

/** Without what has been in the bin for 30 days. */
export const withoutOld = (s: DemoState, now: string): DemoState => ({ ...s, bin: s.bin.filter((entry) => msLeft(entry, now) > 0) });

// ---- into the bin: one deletion, one entry, under the id of the stamp ------------

const rowsWhere = (lists: Lists, which: (list: keyof Lists, row: Row) => boolean) =>
  Object.fromEntries(LISTS.map((list) => [list, (lists[list] as Row[]).filter((row) => which(list, row))])) as unknown as Lists;

function intoBin(
  s: DemoState,
  entry: Pick<BinRec, "kind" | "tripId"> & Partial<BinRec>,
  { id, now }: Stamp,
  isGone: (list: keyof Lists, row: Row) => boolean,
): DemoState {
  const held = rowsWhere(s, isGone);
  const left = { ...withoutOld(s, now), ...rowsWhere(s, (list, row) => !isGone(list, row)) };
  return { ...left, bin: [{ photoIds: [], coverId: null, ...entry, id, deletedAt: now, held }, ...left.bin] };
}

/** Null, here and below: there is nothing to delete any more. */
export function deleteTrip(s: DemoState, tripId: string, stamp: Stamp): DemoState | null {
  if (!s.trips.some((t) => t.id === tripId)) return null;
  return intoBin(s, { kind: "trip", tripId }, stamp, (list, row) => (list === "trips" ? row.id : row.tripId) === tripId);
}

const allPhotos = (s: DemoState): MediaRec[] => [...s.media, ...s.bin.flatMap((entry) => entry.held.media)];

/** Its photos stay in the trip. */
export function deleteMemory(s: DemoState, id: string, stamp: Stamp): { state: DemoState; tripId: string } | null {
  const memory = s.memories.find((m) => m.id === id);
  if (!memory) return null;
  const { tripId } = memory;
  const photoIds = allPhotos(s).flatMap((m) => (m.memoryId === id ? [m.id] : []));
  const next = intoBin(s, { kind: "memory", tripId, photoIds }, stamp, (list, row) => list === "memories" && row.id === id);
  return { state: { ...next, media: next.media.map((m) => (m.memoryId === id ? { ...m, memoryId: null } : m)) }, tripId };
}

export function deleteBooking(s: DemoState, id: string, stamp: Stamp): { state: DemoState; tripId: string } | null {
  const booking = s.bookings.find((b) => b.id === id);
  if (!booking) return null;
  const { tripId } = booking;
  return { state: intoBin(s, { kind: "booking", tripId }, stamp, (list, row) => list === "bookings" && row.id === id), tripId };
}

export function deletePhotos(s: DemoState, tripId: string, ids: string[], stamp: Stamp): DemoState | null {
  const isGone = (list: keyof Lists, row: Row) => list === "media" && row.tripId === tripId && ids.includes(row.id);
  if (!s.media.some((m) => isGone("media", m))) return null;
  const coverId = s.trips.find((t) => t.id === tripId)?.coverMediaId ?? null;
  const isCoverGone = coverId !== null && ids.includes(coverId);
  const next = intoBin(s, { kind: "photos", tripId, coverId: isCoverGone ? coverId : null }, stamp, isGone);
  return isCoverGone ? { ...next, trips: next.trips.map((t) => (t.id === tripId ? { ...t, coverMediaId: null } : t)) } : next;
}

export function deleteMedia(s: DemoState, id: string, stamp: Stamp): DemoState | null {
  const photo = s.media.find((m) => m.id === id);
  return photo ? deletePhotos(s, photo.tripId, [id], stamp) : null;
}

// ---- what is in it ---------------------------------------------------------------

/** What was deleted last comes first. */
export function listBin(s: DemoState, now: string): BinEntryDTO[] {
  const inBin = withoutOld(s, now).bin;
  const tripsInBin = inBin.flatMap((entry) => entry.held.trips);
  return inBin.map((entry) => {
    const { id, kind, tripId, deletedAt, held } = entry;
    const trip = s.trips.find((t) => t.id === tripId);
    const [memory] = kind === "memory" ? held.memories : [];
    const [booking] = kind === "booking" ? held.bookings : [];
    return {
      id,
      kind,
      tripId,
      tripTitle: (trip ?? tripsInBin.find((t) => t.id === tripId))?.title ?? "",
      needsTrip: kind !== "trip" && !trip,
      memory: memory ? { id: memory.id, title: memory.title } : null,
      booking: booking ? { id: booking.id, title: booking.title } : null,
      memories: kind === "trip" ? held.memories.length : 0,
      photos: held.media.length,
      some: [...held.media].sort(byOldest).slice(0, 4).map((m) => ({ id: m.id, thumbUrl: m.thumbUrl })),
      deletedAt,
      daysLeft: Math.min(BIN_DAYS, Math.ceil(msLeft(entry, now) / DAY_MS)),
    };
  });
}

export const getBinEntry = (s: DemoState, id: string, now: string): BinEntryDTO | null => listBin(s, now).find((entry) => entry.id === id) ?? null;

// ---- and out of it again -----------------------------------------------------------

/** The new state, or why it can not come back. */
export function bringBack(s: DemoState, id: string, now: string): DemoState | BinProblem {
  const entry = withoutOld(s, now).bin.find((x) => x.id === id);
  if (!entry) return "notFound";
  const { kind, tripId, held, photoIds, coverId } = entry;
  if (kind !== "trip" && !s.trips.some((t) => t.id === tripId)) return "tripFirst";

  const back = Object.fromEntries(LISTS.map((list) => [list, [...s[list], ...held[list]]])) as unknown as Lists;
  const memoryIds = new Set(back.memories.map((m) => m.id));
  // A photo whose memory is not there (yet) is in none. The photos of a memory find it again, also those still in the bin.
  const link = (m: MediaRec): MediaRec => (photoIds.includes(m.id) && !m.memoryId ? { ...m, memoryId: held.memories[0].id } : m);
  const loosen = (m: MediaRec): MediaRec => (m.memoryId && !memoryIds.has(m.memoryId) ? { ...m, memoryId: null } : m);
  return {
    ...s,
    ...back,
    media: back.media.map((m) => link(loosen(m))),
    trips: back.trips.map((t) => (t.id === tripId && !t.coverMediaId ? { ...t, coverMediaId: coverId } : t)),
    bin: s.bin.filter((x) => x !== entry).map((x) => ({ ...x, held: { ...x.held, media: x.held.media.map(link) } })),
  };
}

/** What came from a trip cannot come back without it, so it goes with the trip. */
export function deleteForGood(s: DemoState, id: string): DemoState | null {
  const entry = s.bin.find((x) => x.id === id);
  if (!entry) return null;
  return { ...s, bin: s.bin.filter((x) => (entry.kind === "trip" ? x.tripId !== entry.tripId : x !== entry)) };
}

/** `until`: when the newest thing was deleted that the page has shown. */
export const emptyBin = (s: DemoState, until: Date): DemoState => ({ ...s, bin: s.bin.filter((x) => Date.parse(x.deletedAt) > until.getTime()) });
