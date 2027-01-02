// Bookings and tickets: what the form accepts, where they stand in the plan, and that nobody else ever gets them.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "@/features/audit/core";
import { addTicketFor, createBookingFor, deleteBookingFor, deleteTicketFor, getBookingFor, listBookingsFor, readTicketFor, updateBookingFor } from "@/features/bookings/core";
import { stopsOf, whenProblem, type When } from "@/features/bookings/days";
import { createBookingSchema, updateBookingSchema } from "@/features/bookings/schema";
import { MAX_BOOKINGS, MAX_TICKETS, type BookingInput } from "@/features/bookings/types";
import { arrangePlan } from "@/features/plan/days";
import { stopLabel } from "@/components/format";
import { createT } from "@/lib/i18n";
import { parseForm } from "@/features/common/form";
import { listMediaFor } from "@/features/media/core";
import { deleteMarkedFiles } from "@/features/media/files";
import { getPhotoTotalsFor } from "@/features/privacy/core";
import { searchFor } from "@/features/search/core";
import { readSearch } from "@/features/search/schema";
import { getTripFor, updateTripFor } from "@/features/trips/core";
import { addPartner, resetDb, seedTwoCouples, testDb } from "./support/db";
import { makeJpeg } from "./support/images";
import { inLine } from "./support/in-line";
import { TestStorage } from "./support/storage";

const MINUTES = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
const nothing = { startsAt: null, endDay: null, endsAt: null, number: null, address: null, note: null };

describe("when something begins and ends", () => {
  const when = (kind: When["kind"], from: string, to = ""): When => {
    const read = (text: string) => ({ day: text.slice(0, 10) || null, at: text.length > 10 ? MINUTES(text.slice(-5)) : null });
    const [start, end] = [read(from), read(to)];
    return { kind, day: start.day!, startsAt: start.at, endDay: to.startsWith("2") ? end.day : null, endsAt: to ? (to.startsWith("2") ? end.at : MINUTES(to)) : null };
  };

  it.each([
    ["a flight over midnight", when("flight", "2026-02-28 23:30", "2026-03-01 07:25")],
    ["a flight over the date line, back to the day before", when("flight", "2026-03-02 00:30", "2026-03-01 17:10")],
    ["a flight over the date line on the same day", when("flight", "2026-03-02 17:00", "2026-03-02 05:10")],
    ["a train on one day", when("train", "2026-03-02 09:00", "11:21")],
    ["a night in a hotel without times", when("hotel", "2026-03-02", "2026-03-03")],
    ["a hotel, nobody knows until when", when("hotel", "2026-03-02 15:00")],
    ["a ticket without a time", when("entrance", "2026-03-02")],
    ["a ticket that ends, nobody knows when it begins", when("entrance", "2026-03-02", "17:00")],
  ])("is fine for %s", (_name, it) => expect(whenProblem(it)).toBeNull());

  it.each([
    ["a train that arrives on the day before", when("train", "2026-03-02", "2026-03-01"), "endDay", "errors.endsBefore"],
    ["a flight that lands two days before", when("flight", "2026-03-03", "2026-03-01"), "endDay", "errors.endsBefore"],
    ["a train that arrives before it leaves", when("train", "2026-03-02 11:00", "2026-03-02 09:00"), "endsAt", "errors.endsBefore"],
    ["a landing at night: on which day?", when("flight", "2026-02-28 23:30", "07:25"), "endDay", "errors.endDayMissing"],
    ["checking out at 10:00: on which day?", when("hotel", "2026-03-02", "10:00"), "endDay", "errors.endDayMissing"],
  ])("is not for %s", (_name, it, field, message) => expect(whenProblem(it)).toEqual({ field, message }));

  const booking = (id: string, it: When) => ({ ...nothing, ...it, id, tripId: "t", title: id, tickets: [] });

  it("stands in the plan twice if it ends on another day", () => {
    const stops = stopsOf([
      booking("hotel", when("hotel", "2026-03-02 15:00", "2026-03-05 10:00")),
      booking("train", when("train", "2026-03-02 09:00", "2026-03-02 11:21")),
      booking("castle", when("entrance", "2026-03-03", "17:00")),
      booking("home", when("flight", "2026-03-06 00:30", "2026-03-05")),
    ]);
    expect(stops.map(({ booking: { id }, isEnd, day, startsAt }) => [id, isEnd, day, startsAt])).toEqual([
      ["hotel", false, "2026-03-02", 900],
      ["hotel", true, "2026-03-05", 600],
      ["train", false, "2026-03-02", 540],
      ["castle", false, "2026-03-03", null],
      ["home", false, "2026-03-06", 30],
      ["home", true, "2026-03-05", null],
    ]);
  });

  it("stands among the lines of its day by the clock, before a line of the same time; outside the trip it is not lost", () => {
    const line = (id: string, startsAt: number | null) => ({ id, day: "2026-03-02", startsAt });
    const stops = stopsOf([
      booking("hotel", when("hotel", "2026-03-02 15:00", "2026-03-04 10:00")),
      booking("train", when("train", "2026-03-02 09:00", "11:21")),
      booking("before", when("flight", "2026-03-01 23:30", "2026-03-02 07:25")),
    ]);
    const { days, outside } = arrangePlan({ startDate: "2026-03-02", endDate: "2026-03-03" }, [...stops, line("coffee", 540), line("walk", null)], "2026-03-02");
    const names = (rows: ((typeof stops)[number] | ReturnType<typeof line>)[]) => rows.map((row) => ("booking" in row ? row.booking.id : row.id));
    expect(days.map(({ items }) => names(items))).toEqual([["before", "train", "coffee", "hotel", "walk"], []]);
    expect(names(outside)).toEqual(["before", "hotel"]);
  });

  it("says in the plan what it is, or what happens to it on that day", () => {
    const t = createT("en");
    const labels = (it: When) => stopsOf([booking("x", it)]).map((stop) => stopLabel(t, stop));
    expect(labels(when("hotel", "2026-03-02 15:00", "2026-03-05"))).toEqual(["Check-in", "Check-out"]);
    expect(labels(when("flight", "2026-03-02 23:30", "2026-03-03 07:25"))).toEqual(["Departure", "Arrival"]);
    expect(labels(when("other", "2026-03-02", "2026-03-03"))).toEqual(["Start", "End"]);
    expect(labels(when("train", "2026-03-02 09:00", "11:21"))).toEqual(["Train or bus, until 11:21"]);
    expect(labels(when("other", "2026-03-02", "2026-03-02"))).toEqual(["Booking"]);
  });
});

describe("the form", () => {
  const parse = (fields: Record<string, string | undefined>, schema: typeof createBookingSchema | typeof updateBookingSchema = createBookingSchema) => {
    const form = new FormData();
    for (const [name, value] of Object.entries({ tripId: "t1", id: "b1", kind: "flight", title: "To Tokyo", day: "2026-03-01", ...fields })) if (value !== undefined) form.set(name, value);
    const result = parseForm<object>(schema, form);
    return result.ok ? result.data : result.state.fieldErrors;
  };

  it("needs a kind, a name and a day", () => {
    expect(parse({})).toEqual({ tripId: "t1", kind: "flight", title: "To Tokyo", day: "2026-03-01", ...nothing });
    expect(parse({ title: " ", day: "", kind: "rocket" })).toEqual({ title: "errors.required", day: "errors.required", kind: "errors.invalid" });
    expect(parse({ kind: undefined })).toEqual({ kind: "errors.required" }); // no chip is tapped: then nothing is sent
  });

  it("takes the day and the time of the end, and the rest", () => {
    expect(parse({ startsAt: "23:30", endDay: "2026-03-02", endsAt: "07:25", number: " QX7T2M ", address: "BKK", note: "gate 5" })).toMatchObject({
      startsAt: 1410, endDay: "2026-03-02", endsAt: 445, number: "QX7T2M", address: "BKK", note: "gate 5",
    });
  });

  it("refuses what cannot be, at the field where it stands", () => {
    expect(parse({ day: "2026-02-30" })).toEqual({ day: "errors.invalid" });
    expect(parse({ endDay: "tomorrow", startsAt: "25:00" })).toEqual({ endDay: "errors.invalid", startsAt: "errors.invalid" });
    expect(parse({ startsAt: "23:30", endsAt: "07:25" })).toEqual({ endDay: "errors.endDayMissing" });
    expect(parse({ kind: "train", endDay: "2026-02-28" })).toEqual({ endDay: "errors.endsBefore" });
    expect(parse({ title: "x".repeat(121), number: "x".repeat(61), address: "x".repeat(301), note: "x".repeat(1001) })).toEqual({
      title: "errors.tooLong", number: "errors.tooLong", address: "errors.tooLong", note: "errors.tooLong",
    });
  });

  it("knows what it held when it was opened", () => {
    const was = JSON.stringify({ kind: "flight", title: "To Tokyo", day: "2026-03-01", startsAt: "", endDay: "", endsAt: "", number: "", address: "", note: "" });
    expect(parse({ was }, updateBookingSchema)).toMatchObject({ id: "b1", was: { kind: "flight", title: "To Tokyo", day: "2026-03-01", ...nothing } });
  });
});

describe("the database", () => {
  const db = testDb();
  let dir: string;
  let storage: TestStorage;
  let s: Awaited<ReturnType<typeof seedTwoCouples>>;
  let alex: Actor;
  let sam: Actor;
  let book: string;
  let trip: string;

  beforeEach(async () => {
    await resetDb(db);
    s = await seedTwoCouples(db);
    dir = await mkdtemp(join(tmpdir(), "mt-bookings-"));
    storage = new TestStorage(dir);
    [book, trip] = [s.a.space.id, s.a.trip.id];
    alex = { coupleSpaceId: book, userId: s.a.user.id };
    sam = { coupleSpaceId: book, userId: (await addPartner(db, book, "Sam")).id };
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  const flight: BookingInput = { kind: "flight", title: "To Tokyo", day: "2026-02-28", startsAt: 1410, endDay: "2026-03-01", endsAt: 445, number: "QX7T2M", address: "BKK", note: "gate 5" };
  const add = async (input: Partial<BookingInput> = {}, newId?: string) => ((await createBookingFor(db, book, trip, { ...flight, ...input }, newId)) as { id: string }).id;
  const list = () => listBookingsFor(db, book, trip);
  const addTicket = async (bookingId: string, by = alex, file?: Buffer) => addTicketFor(db, storage, by, { bookingId, file: file ?? (await makeJpeg(64, 48)) });

  it("saves, changes and shows them in the order in which they happen", async () => {
    const id = await add();
    await add({ kind: "hotel", title: "Hotel", day: "2026-03-01", startsAt: 900, endDay: "2026-03-04", endsAt: 600 });
    await add({ kind: "entrance", title: "No time", day: "2026-03-01", startsAt: null, endDay: null, endsAt: null });
    await add({ kind: "train", title: "Early", day: "2026-03-01", startsAt: 500, endDay: null, endsAt: null });
    expect((await list()).map(({ title }) => title)).toEqual(["To Tokyo", "Early", "Hotel", "No time"]);
    expect(await getBookingFor(db, book, id)).toEqual({ ...flight, id, tripId: trip, tickets: [] });

    expect(await updateBookingFor(db, book, id, { ...flight, kind: "other", day: "2026-03-09", endDay: null, endsAt: null, number: null })).toEqual({ tripId: trip });
    expect(await getBookingFor(db, book, id)).toMatchObject({ kind: "other", day: "2026-03-09", startsAt: 1410, endDay: null, endsAt: null, number: null, address: "BKK" });
  });

  it("keep their day when the trip moves", async () => {
    await db.trip.update({ where: { id: trip }, data: { startDate: new Date("2026-02-28"), endDate: new Date("2026-03-04") } });
    await add();
    await db.planItem.create({ data: { tripId: trip, title: "Walk", day: new Date("2026-03-01") } });
    const moved = { title: "Trip A", description: null, startDate: new Date("2026-04-28"), endDate: new Date("2026-05-02") };
    expect(await updateTripFor(db, book, trip, moved)).toBe(true);
    expect((await db.planItem.findFirstOrThrow()).day?.toISOString()).toBe("2026-04-29T00:00:00.000Z");
    expect(await list()).toMatchObject([{ day: "2026-02-28", endDay: "2026-03-01" }]);
  });

  it("SECURITY: another couple cannot read, add, change or delete anything, and learns nothing", async () => {
    const id = await add();
    const ticket = await addTicket(id);
    const stranger = { coupleSpaceId: s.b.space.id, userId: s.b.user.id };
    const other = stranger.coupleSpaceId;
    expect(await listBookingsFor(db, other, trip)).toEqual([]);
    expect(await getBookingFor(db, other, id)).toBeNull();
    expect(await createBookingFor(db, other, trip, flight)).toBe("errors.notFound");
    expect(await updateBookingFor(db, other, id, { ...flight, title: "x" })).toBe("errors.notFound");
    expect(await deleteBookingFor(db, other, id)).toBeNull();
    await expect(addTicket(id, stranger)).rejects.toMatchObject({ key: "errors.notFound", status: 404 });
    expect(await readTicketFor(db, storage, other, ticket.id, "full")).toBeNull();
    expect(await deleteTicketFor(db, other, ticket.id)).toBe(false);
    expect(await list()).toEqual([{ ...flight, id, tripId: trip, tickets: [ticket] }]);
    expect(await storage.files()).toHaveLength(2);
  });

  it("SECURITY: the same id cannot be used to write into another couple's trip", async () => {
    const newId = "6f1c1f9e-6a55-4d4c-9f57-0c8a5d1e2f30";
    await add({}, newId);
    await expect(createBookingFor(db, s.b.space.id, s.b.trip.id, { ...flight, title: "x" }, newId)).rejects.toThrow();
    expect(await list()).toMatchObject([{ id: newId, title: "To Tokyo" }]);
  });

  it("sent twice because the answer got lost, it is there once", async () => {
    const newId = "6f1c1f9e-6a55-4d4c-9f57-0c8a5d1e2f31";
    expect([await add({}, newId), await add({}, newId)]).toEqual([newId, newId]);
    expect(await list()).toHaveLength(1);
  });

  it("there are 50 at most, also when both add one at the same moment", async () => {
    const day = new Date("2026-03-01");
    await db.booking.createMany({ data: Array.from({ length: MAX_BOOKINGS - 1 }, (_, i) => ({ tripId: trip, kind: "other", title: `${i}`, day })) });
    const last = "6f1c1f9e-6a55-4d4c-9f57-0c8a5d1e2f32";
    const { waiting, results } = await inLine(db, book, () => createBookingFor(db, book, trip, flight, last), () => createBookingFor(db, book, trip, flight));
    expect([waiting, results]).toEqual([2, [{ id: last }, "bookings.full"]]);
    expect(await createBookingFor(db, book, trip, flight, last)).toEqual({ id: last }); // the same again is no new one
    expect(await list()).toHaveLength(MAX_BOOKINGS);
  });

  describe("two people change the same booking", () => {
    it("what the other one has saved meanwhile stays", async () => {
      const id = await add();
      await updateBookingFor(db, book, id, { ...flight, number: "NEW123", startsAt: 1380 }, flight);
      await updateBookingFor(db, book, id, { ...flight, note: "gate 7", endsAt: 500 }, flight);
      expect(await getBookingFor(db, book, id)).toMatchObject({ number: "NEW123", startsAt: 1380, note: "gate 7", endsAt: 500, address: "BKK" });
    });

    it("if the two together cannot be true, nothing is saved and the second one hears it", async () => {
      const train: BookingInput = { ...flight, kind: "train", startsAt: 540, endDay: null, endsAt: 660 };
      const id = await add(train);
      const both = await inLine(db, book,
        () => updateBookingFor(db, book, id, { ...train, startsAt: 650 }, train),
        () => updateBookingFor(db, book, id, { ...train, endsAt: 600 }, train),
      );
      expect(both.results).toEqual([{ tripId: trip }, "bookings.timesChanged"]);
      expect(await getBookingFor(db, book, id)).toMatchObject({ startsAt: 650, endsAt: 660 });
    });
  });

  describe("the pictures of tickets", () => {
    it("are no photos: not in the gallery, not in the trip, not among the numbers", async () => {
      const ticket = await addTicket(await add());
      expect(ticket).toEqual({ id: ticket.id, width: 64, height: 48, thumbUrl: `/api/tickets/${ticket.id}?size=thumb`, fullUrl: `/api/tickets/${ticket.id}` });
      expect((await listMediaFor(db, alex)).items).toEqual([]);
      expect(await getTripFor(db, book, trip)).toMatchObject({ media: [], coverThumbUrl: null });
      const row = await db.ticket.findFirstOrThrow();
      expect(await getPhotoTotalsFor(db, alex)).toEqual({ count: 0, bytes: row.sizeBytes, mine: 1 });
      expect([row.uploadedById, row.coupleSpaceId]).toEqual([alex.userId, book]);
      expect(row.storageKey).toMatch(new RegExp(`^${book}/[0-9a-f-]{36}\\.webp$`));
      expect((await readTicketFor(db, storage, book, ticket.id, "full"))?.mimeType).toBe("image/webp");
    });

    it("are three at most, also when both add one at the same moment, and no file is left over", async () => {
      const id = await add();
      for (let i = 1; i < MAX_TICKETS; i++) await addTicket(id);
      const results = await Promise.allSettled([addTicket(id), addTicket(id, sam), addTicket(id)]);
      expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected", "rejected"]);
      for (const result of results) if (result.status === "rejected") expect(result.reason).toMatchObject({ key: "errors.ticketsFull", status: 409 });
      expect((await list())[0].tickets).toHaveLength(MAX_TICKETS);
      expect([(await storage.files()).length, await db.fileDeletion.count()]).toEqual([2 * MAX_TICKETS, 0]);
    });

    it("must be pictures", async () => {
      const id = await add();
      await expect(addTicket(id, alex, Buffer.from("%PDF-1.7 a ticket"))).rejects.toMatchObject({ key: "errors.unsupportedImage", status: 415 });
      expect([await storage.files(), await db.fileDeletion.count()]).toEqual([[], 0]);
    });

    it("go one by one for good, with their files", async () => {
      const id = await add();
      const [gone, kept] = [await addTicket(id), await addTicket(id)];
      expect(await deleteTicketFor(db, book, gone.id)).toBe(true);
      expect(await deleteTicketFor(db, book, gone.id)).toBe(false);
      expect(await deleteMarkedFiles(db, storage)).toEqual({ deleted: 2, failed: 0 });
      expect((await list())[0].tickets).toEqual([kept]);
      expect([(await storage.files()).length, await db.binEntry.count()]).toEqual([2, 0]);
    });

    it("whose booking is deleted while they are on their way find no place, and leave no file", async () => {
      const id = await add();
      const original = storage.put.bind(storage);
      let isDeleted = false;
      storage.put = async (key, data) => {
        if (!isDeleted) {
          isDeleted = true;
          await deleteBookingFor(db, book, id);
        }
        return original(key, data);
      };
      await expect(addTicket(id)).rejects.toMatchObject({ key: "errors.notFound", status: 404 });
      expect([await storage.files(), await db.fileDeletion.count(), await db.ticket.count()]).toEqual([[], 0, 0]);
    });

    it("the database refuses to delete a booking whose files nobody has marked", async () => {
      const id = await add();
      await addTicket(id);
      await expect(db.booking.delete({ where: { id } })).rejects.toThrow();
      await expect(db.trip.delete({ where: { id: trip } })).rejects.toThrow();
      expect(await list()).toHaveLength(1);
    });
  });

  it("the database takes only the five kinds", async () => {
    await expect(db.booking.create({ data: { tripId: trip, kind: "rocket", title: "t", day: new Date() } })).rejects.toThrow(/Booking_kind_check/);
  });

  it("neither the search nor the log knows anything of them", async () => {
    const id = await add({ title: "Shinkansen 42", note: "Shinkansen 42", address: "Shinkansen 42", number: "Shinkansen 42" });
    const ticket = await addTicket(id);
    expect(JSON.stringify(await searchFor(db, book, readSearch({ q: "Shinkansen 42" })))).not.toContain(id);
    await deleteTicketFor(db, book, ticket.id);
    await deleteBookingFor(db, book, id);
    expect(await db.auditLog.count()).toBe(0);
  });
});
