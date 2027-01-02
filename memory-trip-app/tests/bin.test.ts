// The bin: what somebody deletes lies there for 30 days, shows up nowhere else, and comes back exactly as it was.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Prisma } from "@/app/generated/prisma/client";
import type { Actor } from "@/features/audit/core";
import { allowMemoryFor, chatbotMemoriesFor, memoryNotesFor, setMemoryUseFor } from "@/features/ai-memory/core";
import { bringBackFor, deleteForGoodFor, emptyBinFor, emptyOldBins, getBinEntryFor, listBinFor, readBinThumbFor } from "@/features/bin/core";
import { getTripBookFor } from "@/features/book/core";
import { addTicketFor, createBookingFor, deleteBookingFor, getBookingFor, listBookingsFor, readTicketFor } from "@/features/bookings/core";
import type { BookingInput } from "@/features/bookings/types";
import { getBudgetFor } from "@/features/budget/core";
import { getDashboardFor } from "@/features/dashboard/core";
import { createMediaFor, deleteMediaFor, getMediaFor, listMediaFor, readMediaFileFor, setTripCoverFor } from "@/features/media/core";
import { deleteMarkedFiles } from "@/features/media/files";
import { deletePhotosFor, getTidyFor } from "@/features/media/tidy";
import { createMemoryFor, deleteMemoryFor, getMemoryFor, listMemoriesFor } from "@/features/memories/core";
import { readTripToSaveFor } from "@/features/offline/core";
import { getPackingListFor } from "@/features/packing/core";
import { listPlacesFor } from "@/features/places/core";
import { getPlanFor } from "@/features/plan/core";
import { getPhotoTotalsFor, leaveBookFor } from "@/features/privacy/core";
import { readBookFor } from "@/features/privacy/export-data";
import { blocksFor } from "@/features/privacy/export-parts";
import { listTagsFor, searchFor } from "@/features/search/core";
import { readSearch } from "@/features/search/schema";
import { deleteTripFor, getTripFor, listTripsFor } from "@/features/trips/core";
import { getYearBookFor, getYearFor, listYearsFor } from "@/features/years/core";
import { addPartner, resetDb, seedTwoCouples, testDb } from "./support/db";
import { makeJpeg } from "./support/images";
import { inLine } from "./support/in-line";
import { TestStorage } from "./support/storage";

const db = testDb();
const DAY_MS = 24 * 60 * 60_000;
let dir: string;
let storage: TestStorage;
let s: Awaited<ReturnType<typeof seedTwoCouples>>;
let alex: Actor;
let sam: Actor;
let stranger: Actor;
let trip: string;
let memory: string;

beforeEach(async () => {
  await resetDb(db);
  s = await seedTwoCouples(db);
  dir = await mkdtemp(join(tmpdir(), "mt-bin-"));
  storage = new TestStorage(dir);
  const coupleSpaceId = s.a.space.id;
  alex = { coupleSpaceId, userId: s.a.user.id };
  sam = { coupleSpaceId, userId: (await addPartner(db, coupleSpaceId, "Sam")).id };
  stranger = { coupleSpaceId: s.b.space.id, userId: s.b.user.id };
  [trip, memory] = [s.a.trip.id, s.a.memory.id];
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const upload = async (by = alex, memoryId: string | null = null, tripId = trip) =>
  (await createMediaFor(db, storage, by, { tripId, memoryId, file: await makeJpeg(64, 48), takenAt: new Date("2026-03-01T08:15:00Z") })).id;

const flight: BookingInput = { kind: "flight", title: "เที่ยวบินไป Tokyo", day: "2026-02-28", startsAt: 1410, endDay: "2026-03-01", endsAt: 445, number: "QX7T2M", address: "BKK", note: "gate\n5" };
/** A booking with the picture of its ticket. */
async function book(by = alex, tripId = trip) {
  const { id } = (await createBookingFor(db, by.coupleSpaceId, tripId, flight)) as { id: string };
  const ticket = await addTicketFor(db, storage, by, { bookingId: id, file: await makeJpeg(64, 48) });
  return { id, ticketId: ticket.id };
}

/** At least one row in every table that hangs on a trip. */
async function fillTrip() {
  const photos = [await upload(alex, memory), await upload(sam, memory), await upload(sam)];
  await db.trip.update({ where: { id: trip }, data: { description: "ฤดูหนาว ❄ \"snow\" \\ \n two", startDate: new Date("2026-03-01"), satangPer100Yen: 2345 } });
  await setTripCoverFor(db, alex.coupleSpaceId, trip, photos[1]);
  await db.place.update({ where: { id: s.a.place.id }, data: { latitude: 35.6762, longitude: -139.65031234567891, note: "n" } });
  await db.memoryEntry.update({ where: { id: memory }, data: { authorId: alex.userId, mood: "happy" } });
  await db.memorySide.create({ data: { memoryEntryId: memory, userId: sam.userId, heart: true, content: "ฉันก็อยู่ตรงนั้น" } });
  await db.photoHeart.createMany({ data: ([[0, alex], [0, sam], [2, sam]] as const).map(([i, { userId }]) => ({ mediaId: photos[i], userId })) });
  await db.planItem.createMany({ data: [{ tripId: trip, title: "p", placeId: s.a.place.id, day: new Date("2026-03-02"), startsAt: 570 }, { tripId: trip, title: "idea" }] });
  await db.packingItem.create({ data: { tripId: trip, name: "socks", carrierId: sam.userId, packed: true } });
  await db.budgetItem.create({ data: { tripId: trip, name: "b", category: "food", currency: "JPY", planned: 100, spent: 120, paidById: alex.userId, paidForId: sam.userId } });
  await db.payback.create({ data: { tripId: trip, fromId: sam.userId, currency: "THB", amount: 12345 } });
  await book(sam);
  return photos;
}

type Row = Record<string, unknown>;
const rowsOf = async (table: string): Promise<Row[]> =>
  (await db.$queryRaw<{ row: Row }[]>`SELECT to_jsonb(t) AS "row" FROM ${Prisma.raw(`"${table}"`)} t ORDER BY to_jsonb(t)::text`).map(({ row }) => row);

// The log only grows, and a file may be marked. All other tables have to be the same again.
const MAY_DIFFER = ["_prisma_migrations", "AuditLog", "FileDeletion"];
async function wholeDatabase(): Promise<Record<string, Row[]>> {
  const tables = await db.$queryRaw<{ name: string }[]>`SELECT tablename AS "name" FROM pg_tables WHERE schemaname = 'public'`;
  const names = tables.map(({ name }) => name).filter((name) => !MAY_DIFFER.includes(name));
  return Object.fromEntries(await Promise.all(names.map(async (name) => [name, await rowsOf(name)])));
}

const entries = async (actor = alex) => (await listBinFor(db, actor.coupleSpaceId)).items;
const marked = () => db.fileDeletion.count();
const makeOlder = (days: number, where = {}) => db.$executeRaw`UPDATE "BinEntry" SET "deletedAt" = "deletedAt" - make_interval(days => ${days}::int) WHERE ${"id" in where ? Prisma.sql`"id" = ${where.id}` : Prisma.sql`true`}`;
const log = async () => (await db.auditLog.findMany({ orderBy: [{ createdAt: "asc" }, { id: "asc" }] })).map((line) => [line.userId, line.action, line.resourceId]);

describe("what comes back is the same as before", () => {
  // Not brought back on purpose: what the chatbot may use is a permission, and everybody gives it again themselves.
  const NOT_PACKED = ["AiMemory"];

  it("a trip with everything that can hang on it, and the test knows of every table that does", async () => {
    await fillTrip();
    const before = await wholeDatabase();

    const hanging = await db.$queryRaw<{ name: string }[]>`
      WITH RECURSIVE links AS (
        SELECT conrelid, confrelid FROM pg_constraint WHERE contype = 'f'
      ), hanging AS (
        SELECT '"Trip"'::regclass::oid AS "table"
        UNION SELECT links.conrelid FROM links JOIN hanging ON links.confrelid = hanging."table"
      )
      SELECT relname AS "name" FROM hanging JOIN pg_class ON pg_class.oid = "table"`;
    const names = hanging.map(({ name }) => name).filter((name) => !NOT_PACKED.includes(name));
    expect(names.length).toBeGreaterThan(8);
    // A table without a row here could be forgotten in features/bin/pack.ts, and nobody would notice.
    expect(names.filter((name) => before[name].length === 0)).toEqual([]);

    const entryId = await deleteTripFor(db, sam, trip);
    expect(await db.trip.count({ where: { coupleSpaceId: alex.coupleSpaceId } })).toBe(0);
    expect(await bringBackFor(db, alex, entryId!)).toBeNull();
    expect(await wholeDatabase()).toEqual(before);
    expect(await marked()).toBe(0);
    expect(await storage.files()).toHaveLength(8);
  });

  it.each([["MediaAsset", "BinPhoto"], ["Ticket", "BinTicket"]])("every column of %s is in %s too", async (table, itsBin) => {
    const columns = await db.$queryRaw<{ table: string; names: string[] }[]>`
      SELECT table_name AS "table", array_agg(column_name || ' ' || data_type ORDER BY column_name)::text[] AS "names"
      FROM information_schema.columns WHERE table_name IN (${table}, ${itsBin}) GROUP BY table_name`;
    const [of, inBin] = [table, itsBin].map((name) => columns.find((it) => it.table === name)!.names);
    expect(of.length).toBeGreaterThan(8);
    expect(of.filter((name) => !inBin.includes(name))).toEqual([]);
  });

  it("a booking with the pictures of its tickets, which nobody can open meanwhile", async () => {
    await fillTrip();
    const { id, ticketId } = await book();
    const before = await wholeDatabase();
    const { tripId, entryId } = (await deleteBookingFor(db, alex.coupleSpaceId, id))!;
    expect(tripId).toBe(trip);
    expect(await getBookingFor(db, alex.coupleSpaceId, id)).toBeNull();
    expect(await readTicketFor(db, storage, alex.coupleSpaceId, ticketId, "full")).toBeNull();
    expect(await entries()).toMatchObject([{ kind: "booking", tripTitle: "Trip A", booking: { id, title: flight.title }, memory: null, needsTrip: false, photos: 0, some: [] }]);
    expect(await marked()).toBe(0);
    expect(await bringBackFor(db, sam, entryId)).toBeNull();
    expect(await wholeDatabase()).toEqual(before);
    expect(await readTicketFor(db, storage, alex.coupleSpaceId, ticketId, "full")).not.toBeNull();
  });

  it("a trip that was deleted before the app knew bookings", async () => {
    const entryId = (await deleteTripFor(db, alex, trip))!;
    await db.$executeRaw`UPDATE "BinEntry" SET "content" = "content" #- '{trip,bookings}'`;
    expect(await leaveBookFor(db, sam, { alone: false, deleteMyPhotos: false })).toBe("left");
    await db.$executeRaw`UPDATE "BinEntry" SET "content" = "content" #- '{trip,bookings}'`;
    expect(await bringBackFor(db, alex, entryId)).toBeNull();
    expect(await listBookingsFor(db, alex.coupleSpaceId, trip)).toEqual([]);
  });

  it("a memory with its tags, the words of both and its photos", async () => {
    await fillTrip();
    const before = await wholeDatabase();
    const { tripId, entryId } = (await deleteMemoryFor(db, alex, memory))!;
    expect(tripId).toBe(trip);
    expect(await db.mediaAsset.count({ where: { tripId: trip, memoryEntryId: null } })).toBe(3); // they stay on the trip
    expect(await bringBackFor(db, sam, entryId)).toBeNull();
    expect(await wholeDatabase()).toEqual(before);
  });

  it("a photo, and many photos that were deleted together: as the cover and in their memory again", async () => {
    const photos = await fillTrip();
    const before = await wholeDatabase();
    const cover = async () => (await db.trip.findUniqueOrThrow({ where: { id: trip } })).coverMediaId;

    const one = await deleteMediaFor(db, alex, photos[1]);
    expect(await cover()).toBeNull();
    expect(await bringBackFor(db, alex, one!)).toBeNull();
    expect(await cover()).toBe(photos[1]);

    const was = { [photos[0]]: memory, [photos[1]]: memory };
    const many = await deletePhotosFor(db, alex, { tripId: trip, ids: photos, was });
    expect(await db.mediaAsset.count({ where: { tripId: trip } })).toBe(0);
    expect(await entries()).toMatchObject([{ kind: "photos", photos: 3 }]);
    expect(await bringBackFor(db, alex, (many as { entryId: string }).entryId)).toBeNull();
    const { Trip, ...rest } = await wholeDatabase();
    const { Trip: tripBefore, ...restBefore } = before;
    expect(rest).toEqual(restBefore);
    const withoutTime = (rows: Row[]) => rows.map((row) => ({ ...row, updatedAt: null }));
    expect(withoutTime(Trip)).toEqual(withoutTime(tripBefore));
  });

  it("does not take the cover away from a photo that is the cover now, and not a photo from its new memory", async () => {
    const [first, second] = await fillTrip();
    const entryId = await deleteMediaFor(db, alex, second); // was the cover
    await setTripCoverFor(db, alex.coupleSpaceId, trip, first);
    await bringBackFor(db, alex, entryId!);
    expect((await db.trip.findUniqueOrThrow({ where: { id: trip } })).coverMediaId).toBe(first);

    const gone = (await deleteMemoryFor(db, alex, memory))!;
    const other = await db.memoryEntry.create({ data: { tripId: trip, title: "other", content: "c", happenedAt: new Date() } });
    await db.mediaAsset.update({ where: { id: first }, data: { memoryEntryId: other.id } });
    await bringBackFor(db, alex, gone.entryId);
    const inMemory = async (id: string) => (await db.mediaAsset.findUniqueOrThrow({ where: { id } })).memoryEntryId;
    expect([await inMemory(first), await inMemory(second)]).toEqual([other.id, memory]);
  });

  it.each([
    ["the memory first", ["memory", "photo"], ["memory", "photo"]],
    ["the photo first", ["memory", "photo"], ["photo", "memory"]],
    ["the memory first, deleted the other way round", ["photo", "memory"], ["memory", "photo"]],
    ["the photo first, deleted the other way round", ["photo", "memory"], ["photo", "memory"]],
  ] as const)("a memory and one of its photos find each other, whichever comes back first: %s", async (_name, deleted, back) => {
    const photo = await upload(alex, memory);
    const entry = { memory: "", photo: "" };
    for (const what of deleted) {
      entry[what] = what === "memory" ? (await deleteMemoryFor(db, alex, memory))!.entryId : (await deleteMediaFor(db, alex, photo))!;
    }
    for (const what of back) expect(await bringBackFor(db, alex, entry[what])).toBeNull();
    expect((await db.mediaAsset.findUniqueOrThrow({ where: { id: photo } })).memoryEntryId).toBe(memory);
  });

  it("tags: one that others use meanwhile, and one that is gone meanwhile", async () => {
    const entryId = (await deleteMemoryFor(db, alex, memory))!.entryId;
    expect(await db.tag.count({ where: { coupleSpaceId: alex.coupleSpaceId } })).toBe(0);
    const tag = await db.tag.create({ data: { coupleSpaceId: alex.coupleSpaceId, name: "food" } }); // the same word, a new row
    await bringBackFor(db, alex, entryId);
    const back = await db.memoryEntry.findUniqueOrThrow({ where: { id: memory }, include: { tags: true } });
    expect(back.tags).toEqual([tag]);
  });

  it("works for a trip with nothing in it", async () => {
    const { id } = await db.trip.create({ data: { coupleSpaceId: alex.coupleSpaceId, title: "Empty" } });
    const entryId = await deleteTripFor(db, alex, id);
    expect(await entries()).toMatchObject([{ kind: "trip", tripTitle: "Empty", memories: 0, photos: 0, some: [], needsTrip: false }]);
    expect(await bringBackFor(db, alex, entryId!)).toBeNull();
    expect(await getTripFor(db, alex.coupleSpaceId, id)).toMatchObject({ title: "Empty" });
  });
});

describe("what the page shows", () => {
  it("the last one first, with its trip, its pictures and the days that are left", async () => {
    const photos = await fillTrip();
    await deleteMediaFor(db, alex, photos[2]);
    await makeOlder(10);
    await deleteMemoryFor(db, alex, memory);
    await makeOlder(5);
    await db.trip.update({ where: { id: trip }, data: { title: "New name" } });
    expect(await entries(sam)).toMatchObject([
      { kind: "memory", tripTitle: "New name", memory: { id: memory, title: "Memory A" }, needsTrip: false, photos: 0, some: [], daysLeft: 25 },
      { kind: "photos", tripTitle: "New name", memory: null, photos: 1, some: [{ id: photos[2], thumbUrl: `/api/bin/${photos[2]}` }], daysLeft: 15 },
    ]);
    await deleteTripFor(db, alex, trip);
    expect((await entries()).map(({ kind, tripTitle, needsTrip, memories, photos, daysLeft }) => [kind, tripTitle, needsTrip, memories, photos, daysLeft])).toEqual([
      ["trip", "New name", false, 0, 2, 30],
      ["memory", "New name", true, 0, 0, 25],
      ["photos", "New name", true, 0, 1, 15],
    ]);
  });

  it("four pictures at most, and page after page", async () => {
    const photos = await Promise.all(Array.from({ length: 6 }, () => upload()));
    await deletePhotosFor(db, alex, { tripId: trip, ids: photos });
    expect((await entries())[0].some).toHaveLength(4);
    await db.binEntry.createMany({
      data: Array.from({ length: 21 }, (_, i) => ({ coupleSpaceId: alex.coupleSpaceId, kind: "photos", tripId: trip, content: { coverId: null }, deletedAt: new Date(Date.now() - i * 1000 - 5000) })),
    });
    const first = await listBinFor(db, alex.coupleSpaceId);
    const second = await listBinFor(db, alex.coupleSpaceId, first.nextCursor!);
    expect([first.items.length, second.items.length, second.nextCursor]).toEqual([20, 2, null]);
    expect(new Set([...first.items, ...second.items].map(({ id }) => id)).size).toBe(22);
  });

  it("the small picture, which has no other address meanwhile", async () => {
    const id = await upload();
    const book = alex.coupleSpaceId;
    expect(await readBinThumbFor(db, storage, book, id)).toBeNull(); // it is not in the bin yet
    await deleteMediaFor(db, alex, id);
    expect((await readBinThumbFor(db, storage, book, id))?.mimeType).toBe("image/webp");
    expect(await readMediaFileFor(db, storage, book, id, "thumb")).toBeNull();
    expect(await getMediaFor(db, book, id)).toBeNull();
    await makeOlder(30);
    expect(await readBinThumbFor(db, storage, book, id)).toBeNull();
  });
});

describe("everything else in the app", () => {
  /** What the pages, the search, the chatbot, the saved trip, the trip book and the download read. */
  async function everywhere(tripId: string) {
    const book = alex.coupleSpaceId;
    const one = await Promise.all([getTripFor(db, book, tripId), readTripToSaveFor(db, book, tripId), getTripBookFor(db, alex, tripId), getPlanFor(db, book, tripId), getBudgetFor(db, book, tripId), getPackingListFor(db, book, tripId), getTidyFor(db, alex, tripId)]);
    const all = await Promise.all([
      listTripsFor(db, book), listMemoriesFor(db, book), listPlacesFor(db, book), listMediaFor(db, alex), listTagsFor(db, book), getDashboardFor(db, book, "2026-03-02"),
      getYearFor(db, book, 2025, "2026-03-02"), listYearsFor(db, book, "2026-03-02"), getYearBookFor(db, alex, 2025, "2026-03-02"),
      searchFor(db, book, readSearch({ q: "Nara" })), searchFor(db, book, readSearch({ tag: "deer" })), readBookFor(db, alex), blocksFor(db, book), memoryNotesFor(db, alex), chatbotMemoriesFor(db, alex),
    ]);
    return { one, all };
  }

  it("shows nothing that is in the bin, as if it had never been there", async () => {
    await setMemoryUseFor(db, alex, true);
    const before = await everywhere("nara");
    await db.trip.create({ data: { id: "nara", coupleSpaceId: alex.coupleSpaceId, title: "Nara", startDate: new Date("2025-03-01"), endDate: new Date("2025-03-04") } });
    await db.place.create({ data: { tripId: "nara", name: "Nara Park" } });
    await db.planItem.create({ data: { tripId: "nara", title: "Feed the deer in Nara" } });
    await createMemoryFor(db, alex, "nara", { title: "Nara", content: "Nara", happenedAt: new Date("2025-03-02T10:00:00Z"), mood: "happy", tags: ["deer"] });
    const [written] = (await listMemoriesFor(db, alex.coupleSpaceId, { tripId: "nara" })).items;
    await allowMemoryFor(db, alex, written.id);
    const photos = [await upload(alex, written.id, "nara"), await upload(alex, null, "nara")];
    const full = await everywhere("nara");
    for (const [i, part] of [...full.one, ...full.all].entries()) expect(part, `no. ${i} has something to hide`).not.toEqual([...before.one, ...before.all][i]);

    await deleteMemoryFor(db, alex, written.id);
    expect(await getMemoryFor(db, alex.coupleSpaceId, written.id)).toBeNull();
    await deletePhotosFor(db, alex, { tripId: "nara", ids: photos });
    expect((await listMediaFor(db, alex)).items).toEqual(before.all[3].items);
    await deleteTripFor(db, alex, "nara");
    expect(await entries()).toHaveLength(3);
    expect(await everywhere("nara")).toEqual(before);
  });
});

describe("when its trip is in the bin too", () => {
  it("the trip comes back first, then the rest", async () => {
    const photos = await fillTrip();
    const photo = (await deleteMediaFor(db, alex, photos[0]))!;
    const words = (await deleteMemoryFor(db, alex, memory))!.entryId;
    const all = (await deleteTripFor(db, alex, trip))!;
    expect([await bringBackFor(db, alex, photo), await bringBackFor(db, alex, words)]).toEqual(["tripFirst", "tripFirst"]);
    expect(await entries()).toHaveLength(3); // nothing happened
    expect([await bringBackFor(db, alex, all), await bringBackFor(db, alex, words), await bringBackFor(db, alex, photo)]).toEqual([null, null, null]);
    expect(await getTripFor(db, alex.coupleSpaceId, trip)).toMatchObject({ media: [{}, {}, {}], memories: [{ id: memory, media: [{}, {}] }] });
    expect(await entries()).toEqual([]);
  });

  it("if the trip is deleted for good, they go with it, and nothing else does", async () => {
    const photos = await fillTrip();
    await deleteMediaFor(db, alex, photos[0]);
    await deleteMemoryFor(db, alex, memory);
    const other = await db.trip.create({ data: { coupleSpaceId: alex.coupleSpaceId, title: "Other" } });
    await deleteMediaFor(db, alex, await upload(alex, null, other.id));
    const all = (await deleteTripFor(db, alex, trip))!;
    await deleteForGoodFor(db, sam, all);
    expect(await entries()).toMatchObject([{ kind: "photos", tripTitle: "Other" }]);
    expect(await deleteMarkedFiles(db, storage)).toEqual({ deleted: 8, failed: 0 });
    expect(await storage.files()).toHaveLength(2);
  });

  it("a booking comes back into its trip, or goes with it", async () => {
    const [first, second] = [await book(), await book()];
    const entryId = (await deleteBookingFor(db, alex.coupleSpaceId, first.id))!.entryId;
    const all = (await deleteTripFor(db, alex, trip))!;
    expect(await entries()).toMatchObject([{ kind: "trip" }, { kind: "booking", needsTrip: true }]);
    expect(await bringBackFor(db, alex, entryId)).toBe("tripFirst");
    expect([await bringBackFor(db, alex, all), await bringBackFor(db, alex, entryId)]).toEqual([null, null]);
    expect((await listBookingsFor(db, alex.coupleSpaceId, trip)).map(({ id, tickets }) => [id, tickets.length]).sort()).toEqual([[first.id, 1], [second.id, 1]].sort());

    await deleteBookingFor(db, alex.coupleSpaceId, first.id);
    await deleteForGoodFor(db, sam, (await deleteTripFor(db, alex, trip))!);
    expect([await db.binEntry.count(), await db.binTicket.count(), await marked()]).toEqual([0, 0, 4]);
  });
});

describe("gone for good", () => {
  it("at once if somebody says so, with the files, and only this one", async () => {
    const photos = [await upload(), await upload()];
    const [first] = [await deleteMediaFor(db, alex, photos[0]), await deleteMediaFor(db, alex, photos[1])];
    expect(await deleteMarkedFiles(db, storage)).toEqual({ deleted: 0, failed: 0 }); // the files stay with the bin
    expect(await deleteForGoodFor(db, sam, first!)).toBe(true);
    expect(await deleteMarkedFiles(db, storage)).toEqual({ deleted: 2, failed: 0 });
    expect([await bringBackFor(db, alex, first!), await deleteForGoodFor(db, alex, first!)]).toEqual(["notFound", false]);
    expect(await entries()).toHaveLength(1);
    expect(await storage.files()).toHaveLength(2);
  });

  it("all of it with one tap, but not what the other one has deleted since the page was opened", async () => {
    await deleteMediaFor(db, alex, await upload());
    await deleteMemoryFor(db, alex, memory);
    const [{ deletedAt }] = await entries();
    await new Promise((later) => setTimeout(later, 5));
    await deleteTripFor(db, sam, trip);
    await emptyBinFor(db, alex, new Date(deletedAt));
    expect(await entries()).toMatchObject([{ kind: "trip" }]);
    expect(await marked()).toBe(2);
  });

  it("after 30 days by the clock of the server: nobody sees it or brings it back, and the daily run deletes it", async () => {
    const [young, old] = [(await deleteMediaFor(db, alex, await upload()))!, (await deleteMediaFor(db, alex, await upload()))!];
    await makeOlder(29, { id: young });
    await makeOlder(30, { id: old });
    expect(await entries()).toMatchObject([{ id: young, daysLeft: 1 }]);
    expect(await getBinEntryFor(db, alex.coupleSpaceId, old)).toBeNull();
    expect(await bringBackFor(db, alex, old)).toBe("notFound");

    await emptyOldBins(db);
    expect((await db.binEntry.findMany()).map(({ id }) => id)).toEqual([young]);
    expect(await deleteMarkedFiles(db, storage)).toEqual({ deleted: 2, failed: 0 });
    expect(await bringBackFor(db, alex, young)).toBeNull();
    expect(await storage.files()).toHaveLength(2);
  });

  it("the next deletion takes the old ones along, only in its own book", async () => {
    await deleteMediaFor(db, alex, await upload());
    await deleteMemoryFor(db, stranger, s.b.memory.id);
    await makeOlder(31);
    await deleteMemoryFor(db, alex, memory);
    expect((await db.binEntry.findMany({ orderBy: { deletedAt: "asc" } })).map(({ kind, coupleSpaceId }) => [kind, coupleSpaceId])).toEqual([
      ["memory", stranger.coupleSpaceId],
      ["memory", alex.coupleSpaceId],
    ]);
    expect(await marked()).toBe(2);
  });

  it("the database refuses to delete an entry or a book whose files nobody has marked", async () => {
    const entryId = (await deleteMediaFor(db, alex, await upload()))!;
    await expect(db.binEntry.delete({ where: { id: entryId } })).rejects.toThrow();
    await expect(db.coupleSpace.delete({ where: { id: alex.coupleSpaceId } })).rejects.toThrow();
    expect(await entries()).toHaveLength(1);
  });
});

describe("two people at the same moment", () => {
  it("bringing back and deleting for good: the first one wins, the other one hears it, and no file is lost or left over", async () => {
    const [saved, lost] = [await upload(), await upload()];
    const [back, gone] = [(await deleteMediaFor(db, alex, saved))!, (await deleteMediaFor(db, alex, lost))!];
    const atOnce = async (...both: (() => Promise<unknown>)[]) => (await inLine(db, alex.coupleSpaceId, ...both)).results;
    expect(await atOnce(() => bringBackFor(db, alex, back), () => deleteForGoodFor(db, sam, back))).toEqual([null, false]);
    expect(await atOnce(() => deleteForGoodFor(db, sam, gone), () => bringBackFor(db, alex, gone))).toEqual([true, "notFound"]);
    await deleteMarkedFiles(db, storage);
    expect((await listMediaFor(db, alex)).items).toMatchObject([{ id: saved }]);
    expect(await readMediaFileFor(db, storage, alex.coupleSpaceId, saved, "full")).not.toBeNull();
    expect([await db.binEntry.count(), await db.binPhoto.count(), (await storage.files()).length]).toEqual([0, 0, 2]);
  });

  it("bringing back while the daily run deletes what is too old: no file is lost or left over", async () => {
    for (let round = 0; round < 12; round++) {
      const id = await upload();
      const entryId = (await deleteMediaFor(db, alex, id))!;
      // So close to the end that it is over while both are working.
      await db.binEntry.update({ where: { id: entryId }, data: { deletedAt: new Date(Date.now() - 30 * DAY_MS + round) } });
      const [back] = await Promise.all([bringBackFor(db, alex, entryId), emptyOldBins(db)]);
      await emptyOldBins(db);
      await deleteMarkedFiles(db, storage);
      const isThere = (await readMediaFileFor(db, storage, alex.coupleSpaceId, id, "full")) !== null;
      expect(isThere).toBe(back === null);
    }
  });

  it("two taps bring it back once", async () => {
    const entryId = (await deleteTripFor(db, alex, trip))!;
    const tap = () => bringBackFor(db, alex, entryId);
    expect((await inLine(db, alex.coupleSpaceId, tap, tap, tap)).results).toEqual([null, "notFound", "notFound"]);
    expect(await db.trip.count({ where: { coupleSpaceId: alex.coupleSpaceId } })).toBe(1);
  });
});

describe("leaving the book", () => {
  it("the bin stays with the other one, and nothing in it is the leaver's alone", async () => {
    await fillTrip();
    await deleteMediaFor(db, alex, await upload(sam));
    const words = (await deleteMemoryFor(db, alex, memory))!.entryId;
    await bringBackFor(db, alex, words);
    await db.memoryEntry.create({ data: { tripId: trip, authorId: sam.userId, title: "Sam's", content: "c", happenedAt: new Date(), sides: { create: { userId: alex.userId, content: "Alex's side" } } } });
    const all = (await deleteTripFor(db, alex, trip))!;

    expect(await leaveBookFor(db, sam, { alone: false, deleteMyPhotos: false })).toBe("left");
    const rows = JSON.stringify([await rowsOf("BinEntry"), await rowsOf("BinPhoto"), await rowsOf("BinTicket")]);
    expect(rows).not.toContain(sam.userId);
    expect(rows).not.toContain("ฉันก็อยู่ตรงนั้น");
    expect(rows).toContain("Alex's side");

    expect(await bringBackFor(db, alex, all)).toBeNull();
    const memories = await db.memoryEntry.findMany({ where: { tripId: trip }, orderBy: { title: "asc" }, select: { title: true, authorId: true, sides: { select: { content: true } } } });
    expect(memories).toEqual([
      { title: "Memory A", authorId: alex.userId, sides: [] },
      { title: "Sam's", authorId: null, sides: [{ content: "Alex's side" }] },
    ]);
    expect(await db.budgetItem.findMany({ select: { paidById: true, paidForId: true } })).toEqual([{ paidById: null, paidForId: null }]);
    expect([await db.payback.count(), (await db.packingItem.findFirstOrThrow()).carrierId]).toEqual([0, null]);
    expect([await db.mediaAsset.count({ where: { tripId: trip } }), await db.ticket.count()]).toEqual([3, 1]);
  });

  it("with the pictures they have added, also those in the bin, and a trip without its cover still comes back", async () => {
    const photos = await fillTrip(); // the second one is Sam's, and the cover
    const mixed = [await upload(alex), await upload(sam)];
    await deletePhotosFor(db, alex, { tripId: trip, ids: mixed });
    await deleteMediaFor(db, alex, await upload(sam));
    const all = (await deleteTripFor(db, alex, trip))!;
    expect(await getPhotoTotalsFor(db, sam)).toMatchObject({ count: 0, mine: 5 }); // one is that of a ticket

    expect(await leaveBookFor(db, sam, { alone: false, deleteMyPhotos: true })).toBe("left");
    expect(await deleteMarkedFiles(db, storage)).toEqual({ deleted: 10, failed: 0 });
    expect((await entries()).map(({ kind, photos }) => [kind, photos])).toEqual([["trip", 1], ["photos", 1]]); // an empty one is gone
    expect(await bringBackFor(db, alex, all)).toBeNull();
    expect(await getTripFor(db, alex.coupleSpaceId, trip)).toMatchObject({ coverThumbUrl: null, media: [{ id: photos[0] }] });
    expect(await listBookingsFor(db, alex.coupleSpaceId, trip)).toMatchObject([{ title: flight.title, tickets: [] }]);
  });

  it("if the whole book is deleted, the bin goes at once with all its files", async () => {
    await fillTrip();
    await deleteTripFor(db, alex, trip);
    await deleteMemoryFor(db, stranger, s.b.memory.id);
    await leaveBookFor(db, sam, { alone: false, deleteMyPhotos: false });
    expect(await leaveBookFor(db, alex, { alone: true, deleteMyPhotos: false })).toBe("book-deleted");
    await deleteMarkedFiles(db, storage);
    expect([await db.binPhoto.count(), await db.binTicket.count(), await storage.files()]).toEqual([0, 0, []]);
    expect((await db.binEntry.findMany()).map(({ coupleSpaceId }) => coupleSpaceId)).toEqual([stranger.coupleSpaceId]);
  });
});

describe("SECURITY: somebody from another book", () => {
  it("sees nothing, brings nothing back and deletes nothing", async () => {
    const id = await upload();
    const entryId = (await deleteMediaFor(db, alex, id))!;
    const book = stranger.coupleSpaceId;
    expect(await entries(stranger)).toEqual([]);
    expect(await listBinFor(db, book, entryId)).toEqual({ items: [], nextCursor: null });
    expect(await getBinEntryFor(db, book, entryId)).toBeNull();
    expect(await readBinThumbFor(db, storage, book, id)).toBeNull();
    expect(await bringBackFor(db, stranger, entryId)).toBe("notFound");
    expect(await deleteForGoodFor(db, stranger, entryId)).toBe(false);
    await emptyBinFor(db, stranger, new Date(Date.now() + DAY_MS));
    expect(await entries()).toHaveLength(1);
    expect(await marked()).toBe(0);
    expect((await log()).filter(([userId]) => userId === stranger.userId)).toEqual([]);
  });
});

describe("the log", () => {
  it("says who brought what back or deleted it for good, with ids and nothing else; no entry names a person", async () => {
    const photos = [await upload(), await upload()];
    const many = (await deletePhotosFor(db, alex, { tripId: trip, ids: photos })) as { entryId: string };
    const words = (await deleteMemoryFor(db, alex, memory))!.entryId;
    expect(JSON.stringify(await rowsOf("BinEntry"))).not.toContain(alex.userId);
    await db.auditLog.deleteMany();
    await bringBackFor(db, sam, words);
    await deleteForGoodFor(db, sam, many.entryId);
    const all = (await deleteTripFor(db, alex, trip))!;
    await deleteForGoodFor(db, alex, all);
    await deleteForGoodFor(db, alex, all); // a second tap
    await emptyBinFor(db, alex, new Date()); // nothing in it
    expect(await log()).toEqual([
      [sam.userId, "bin.bring-back", memory],
      ...[...photos].sort().map((id) => [sam.userId, "bin.delete", id]),
      [alex.userId, "trip.delete", trip],
      [alex.userId, "bin.delete", trip],
    ]);
  });
});
