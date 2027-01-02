// Our year: what belongs to it, what the page shows of it, and its book.
import { beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "@/features/audit/core";
import { MAX_BOOK_MEMORIES, MAX_BOOK_PHOTOS } from "@/features/book/types";
import { getDashboardFor } from "@/features/dashboard/core";
import { setPhotoHeartsFor } from "@/features/media/core";
import type { TripHead } from "@/features/trips/types";
import { arrangeYear, choose, lookBack, photosToRead, readYear, spansIn, tripsIn, withPhotos, yearsWithSomething, yearToLookBackOn, type Dated, type DatedMemory } from "@/features/years/year";
import { isEmptyYearBook } from "@/features/years/book";
import { getYearBookFor, getYearFor, listYearsFor } from "@/features/years/core";
import type { YearBook } from "@/features/years/types";
import { actorOf, addPartner, resetDb, seedTwoCouples, testDb } from "./support/db";

const trip = (id: string, startDate: string | null, endDate: string | null = null): TripHead => ({ id, title: `Trip ${id}`, startDate, endDate });
const thing = (id: string, tripId: string, at: string, more: Partial<Dated> = {}): Dated => ({ id, tripId, at: `${at}:00.000Z`, hearts: 0, ...more });
const memory = (id: string, tripId: string, at: string): DatedMemory => ({ ...thing(id, tripId, at), title: `About ${id}` });
const arrange = (year: number, today: string, trips: TripHead[], memories: DatedMemory[] = [], photos: Dated[] = [], undated: [string, number][] = []) =>
  arrangeYear({ year, today, trips, memories, photos, undated: new Map(undated) });

describe("the days of a year", () => {
  const newYear = trip("new-year", "2026-12-29", "2027-01-03");

  it("gives a trip over New Year to both years, each with its own days", () => {
    expect(spansIn(2026, [newYear], "2027-06-01")).toEqual([{ tripId: "new-year", first: "2026-12-29", last: "2026-12-31" }]);
    expect(spansIn(2027, [newYear], "2027-06-01")).toEqual([{ tripId: "new-year", first: "2027-01-01", last: "2027-01-03" }]);
    expect(arrange(2026, "2027-06-01", [newYear]).counts).toMatchObject({ trips: 1, daysAway: 3 });
    expect(arrange(2027, "2027-06-01", [newYear]).counts).toMatchObject({ trips: 1, daysAway: 3 });
    expect(spansIn(2025, [newYear], "2027-06-01")).toEqual([]);
  });

  it("counts a day once, also if it is in two trips", () => {
    const year = arrange(2026, "2027-01-02", [trip("long", "2026-04-01", "2026-04-10"), trip("side", "2026-04-09", "2026-04-12")]);
    expect(year.counts).toMatchObject({ trips: 2, daysAway: 12 }); // 1 to 12 April, and not 10 + 4
    expect(year.months).toMatchObject([{ month: "2026-04", daysAway: 12 }]);
  });

  it("knows 29 February", () => {
    const winter = trip("winter", "2028-02-27", "2028-03-01");
    expect(arrange(2028, "2030-01-01", [winter]).months.map(({ month, daysAway }) => [month, daysAway])).toEqual([["2028-02", 3], ["2028-03", 1]]);
    expect(arrange(2027, "2030-01-01", [trip("w", "2027-02-27", "2027-03-01")]).counts.daysAway).toBe(3); // 27 and 28 February, 1 March
  });

  it("counts only days that are not still to come", () => {
    const trips = [trip("now", "2026-04-01", "2026-04-10"), trip("ahead", "2026-08-01", "2026-08-05")];
    const year = arrange(2026, "2026-04-03", trips);
    expect(year).toMatchObject({ until: "2026-04-03", counts: { trips: 1, daysAway: 3 } });
    expect(year.months[0].stops[0].days).toEqual({ first: "2026-04-01", last: "2026-04-03" });
    expect(arrange(2026, "2026-03-31", trips).months).toEqual([]);
    expect(arrange(2026, "2027-01-01", trips)).toMatchObject({ until: null, counts: { trips: 2, daysAway: 15 } });
  });

  it("come in the order of time, whatever the order of the list: on the line a trip lies on top of one that began before", () => {
    const trips = [trip("side", "2026-04-03", "2026-04-05"), trip("long", "2026-04-01", "2026-04-10")];
    expect(spansIn(2026, trips, "2027-01-01").map(({ tripId }) => tripId)).toEqual(["long", "side"]);
  });

  it("counts a trip without an end date as one day", () => {
    expect(arrange(2026, "2027-01-01", [trip("day", "2026-05-05")]).counts).toMatchObject({ trips: 1, daysAway: 1 });
  });
});

describe("month by month", () => {
  it("cuts a trip where the month ends, on a real day", () => {
    const { months } = arrange(2026, "2027-01-01", [trip("a", "2026-04-28", "2026-05-03")]);
    expect(months.map(({ daysAway, stops }) => [daysAway, stops[0].days?.first, stops[0].days?.last])).toEqual([
      [3, "2026-04-28", "2026-04-30"],
      [3, "2026-05-01", "2026-05-03"],
    ]);
  });

  it("puts a memory and a photo into the month of their own date, and into a trip without dates as well", () => {
    const trips = [trip("dated", "2026-04-01", "2026-04-05"), trip("undated", null)];
    const year = arrange(2026, "2027-01-01", trips, [memory("m1", "dated", "2026-02-10T09:00"), memory("m2", "undated", "2026-07-01T10:00")], [thing("p1", "undated", "2026-07-02T10:00")]);
    expect(year.months.map(({ month, stops }) => [month, stops.map(({ trip, days, memories, photos }) => [trip.id, days !== null, memories.total, photos.total])])).toEqual([
      ["2026-02", [["dated", false, 1, 0]]], // the tickets were bought long before
      ["2026-04", [["dated", true, 0, 0]]],
      ["2026-07", [["undated", false, 1, 1]]],
    ]);
    expect(year.counts).toEqual({ trips: 2, daysAway: 5, memories: 2, photos: 1 });
    expect(year.months[0].stops[0].memories.items).toEqual([{ id: "m1", title: "About m1" }]);
    expect(year.noDates).toEqual([{ id: "undated", title: "Trip undated" }]);
  });

  it("does not count a trip that is still to come, only because somebody has written about it", () => {
    const year = arrange(2026, "2027-01-02", [trip("ahead", "2027-03-01", "2027-03-05")], [memory("m", "ahead", "2026-12-24T18:00")]);
    expect(year.counts).toEqual({ trips: 0, daysAway: 0, memories: 1, photos: 0 });
    expect(year.months).toMatchObject([{ month: "2026-12", daysAway: 0, stops: [{ trip: { id: "ahead" }, memories: { total: 1 } }] }]);
  });

  it("stands in the order of time", () => {
    const trips = [trip("late", "2026-04-20", "2026-04-21"), trip("early", "2026-04-02", "2026-04-03"), trip("none", null)];
    const { months } = arrange(2026, "2027-01-01", trips, [], [thing("p", "none", "2026-04-10T10:00")]);
    expect(months[0].stops.map(({ trip }) => trip.id)).toEqual(["early", "none", "late"]);
  });

  it("shows three of many, and says how many there are", () => {
    const photos = Array.from({ length: 9 }, (_, i) => thing(`p${i}`, "a", `2026-04-0${1 + Math.floor(i / 3)}T1${i}:00`));
    const { months } = arrange(2026, "2027-01-01", [trip("a", "2026-04-01", "2026-04-05")], [], photos);
    expect(months[0].stops[0].photos.total).toBe(9);
    expect(months[0].stops[0].photos.items.map(({ id }) => id)).toEqual(["p0", "p3", "p6"]); // the first of each day
  });
});

describe("what nobody can count", () => {
  const trips = [trip("here", "2026-04-01", "2026-04-05"), trip("later", "2027-04-01"), trip("no-dates", null), trip("empty", null)];

  it("is said, but only for the trips of this year", () => {
    const year = arrange(2026, "2028-01-01", trips, [], [thing("p", "no-dates", "2026-07-02T10:00")], [["here", 4], ["later", 9], ["no-dates", 1], ["empty", 2]]);
    expect(year.undated).toEqual([{ id: "here", title: "Trip here", photos: 4 }, { id: "no-dates", title: "Trip no-dates", photos: 1 }]);
    expect(year.noDates).toEqual([{ id: "no-dates", title: "Trip no-dates" }]);
    expect(year.counts.photos).toBe(1); // those without a date are in no year
  });
});

describe("the photos themselves", () => {
  const photo = (id: string) => ({ id, tripId: "a", memoryId: null, width: 1, height: 1, takenAt: null, createdAt: "", thumbUrl: "", fullUrl: "", tripTitle: "", hearts: [] });

  it("come into their places, and one that is gone by now leaves no hole", () => {
    const year = arrange(2026, "2027-01-01", [trip("a", "2026-04-30", "2026-05-01")], [], [thing("p1", "a", "2026-04-30T10:00"), thing("p2", "a", "2026-05-01T10:00"), thing("p3", "a", "2026-05-01T11:00")]);
    expect(photosToRead(year)).toEqual(["p1", "p2", "p3"]);
    const months = withPhotos(year, [photo("p3"), photo("p1")]).months;
    expect(months.map(({ stops }) => stops[0].photos)).toEqual([{ total: 1, items: [photo("p1")] }, { total: 2, items: [photo("p3")] }]);
  });
});

describe("the order of the trips in a book", () => {
  it("is that of their days, whatever was written about them before", () => {
    const trips = [trip("none", null), trip("may", "2026-05-01"), trip("march", "2026-03-01"), trip("next", "2027-03-01"), trip("nothing", "2025-01-01")];
    const dated = [thing("p", "none", "2026-04-02T10:00"), thing("m3", "next", "2026-12-24T10:00"), thing("m1", "may", "2026-01-05T10:00"), thing("m2", "none", "2026-04-01T10:00")];
    expect(tripsIn(2026, trips, "2027-01-02", dated)).toEqual(["march", "none", "may", "next"]);
  });
});

describe("what to show of many", () => {
  const day = (d: number, count: number, more: Partial<Dated> = {}) =>
    Array.from({ length: count }, (_, i) => thing(`${d}-${i}${more.hearts ?? ""}${more.isLoose ? "l" : ""}`, "a", `2026-04-0${d}T${10 + i}:00`, more));
  const ids = (things: Dated[]) => things.map(({ id }) => id);

  it("is everything, if it fits", () => expect(ids(choose(day(1, 3), 3))).toEqual(["1-0", "1-1", "1-2"]));

  it("lets every day have its turn, and keeps the order of time", () => {
    expect(ids(choose([...day(1, 9), ...day(2, 1), ...day(3, 2)], 5))).toEqual(["1-0", "1-1", "2-0", "3-0", "3-1"]);
  });

  it("takes those first that have the most hearts, whatever their day", () => {
    const things = [...day(1, 4), thing("one", "a", "2026-04-02T09:00", { hearts: 1 }), thing("both", "a", "2026-04-02T10:00", { hearts: 2 }), ...day(3, 4)];
    expect(ids(choose(things, 1))).toEqual(["both"]);
    expect(ids(choose(things, 2))).toEqual(["one", "both"]);
    expect(ids(choose(things, 4))).toEqual(["1-0", "one", "both", "3-0"]);
  });

  it("gives the next turn to a day that has nothing yet, also if others were chosen for their hearts", () => {
    const things = [...day(1, 3), thing("loved", "a", "2026-04-01T20:00", { hearts: 1 }), ...day(2, 3), ...day(3, 1)];
    expect(ids(choose(things, 3))).toEqual(["loved", "2-0", "3-0"]);
    expect(ids(choose(things, 5))).toEqual(["1-0", "loved", "2-0", "2-1", "3-0"]);
  });

  it("takes a photo of a memory before one without, but not before one with a heart", () => {
    const things = [thing("loose", "a", "2026-04-01T08:00", { isLoose: true }), thing("story", "a", "2026-04-01T09:00", { isLoose: false }), thing("loved", "a", "2026-04-01T10:00", { isLoose: true, hearts: 1 })];
    expect(ids(choose(things, 1))).toEqual(["loved"]);
    expect(ids(choose(things, 2))).toEqual(["story", "loved"]);
  });
});

describe("which years there are", () => {
  it("are those with a day away, a memory or a photo, the latest first", () => {
    const trips = [trip("a", "2023-12-30", "2024-01-02"), trip("ahead", "2028-01-01", "2028-01-05"), trip("none", null)];
    expect(yearsWithSomething(trips, [2021, 2024], "2027-01-02")).toEqual([2024, 2023, 2021]);
    expect(yearsWithSomething(trips, [], "2028-01-01")).toEqual([2028, 2024, 2023]);
    expect(yearsWithSomething([], [], "2027-01-02")).toEqual([]);
  });

  it("do not count a trip, or a part of it, that is still to come", () => {
    expect(yearsWithSomething([trip("a", "2026-08-01", "2026-08-05")], [], "2026-07-31")).toEqual([]);
    expect(yearsWithSomething([trip("a", "2026-12-30", "2027-01-02")], [], "2026-12-31")).toEqual([2026]);
  });

  it("stay few after a wrong date", () => {
    const years = yearsWithSomething([trip("typo", "0202-04-01", "2026-04-05")], [99, 202, 9999], "2027-01-02");
    expect(years).toHaveLength(60);
    expect([years[0], years.at(-1)]).toEqual([2026, 1967]);
  });

  it("are read from the address, and nothing else is", () => {
    expect(readYear("2026")).toBe(2026);
    for (const text of ["", "26", "02026", "2026 ", "20x6", "-2026", "3000", "0202", "2026/book", "٢٠٢٦"]) expect(readYear(text)).toBeNull();
  });
});

describe("looking back around New Year", () => {
  it("is offered from 26 December to 31 January", () => {
    const days: [string, number | null][] = [["2026-12-25", null], ["2026-12-26", 2026], ["2026-12-31", 2026], ["2027-01-01", 2026], ["2027-01-31", 2026], ["2027-02-01", null], ["2026-07-01", null]];
    for (const [today, year] of days) expect([today, yearToLookBackOn(today)]).toEqual([today, year]);
  });

  it("is not offered for a year without anything", () => {
    const trips = [trip("a", "2026-04-01", "2026-04-05")];
    expect(lookBack(trips, "2027-01-02", false)).toEqual({ year: 2026, spans: [{ tripId: "a", first: "2026-04-01", last: "2026-04-05" }] });
    expect(lookBack(trips, "2028-01-02", false)).toBeNull();
    expect(lookBack(trips, "2028-01-02", true)).toEqual({ year: 2027, spans: [] });
    expect(lookBack(trips, "2026-07-01", true)).toBeNull();
  });
});

describe("read from the database", () => {
  const db = testDb();
  const TODAY = "2027-01-02";
  let alex: Actor, sam: Actor, stranger: Actor;
  beforeEach(async () => {
    await resetDb(db);
    const { a, b } = await seedTwoCouples(db);
    [alex, stranger] = [actorOf(a), actorOf(b)];
    sam = { ...alex, userId: (await addPartner(db, alex.coupleSpaceId, "Sam")).id };
    await db.trip.deleteMany(); // what the seed has written
  });

  const addTrip = (id: string, start: string | null, end: string | null = null, { coupleSpaceId } = alex, description: string | null = null) =>
    db.trip.create({ data: { id, coupleSpaceId, title: `Trip ${id}`, description, startDate: start && new Date(start), endDate: end && new Date(end) } });
  const addMemory = (id: string, tripId: string, at: string) =>
    db.memoryEntry.create({ data: { id, tripId, title: `About ${id}`, content: "text", happenedAt: new Date(`${at}:00Z`) } });
  const row = (id: string, tripId: string, at: string | null, memoryEntryId: string | null = null, { coupleSpaceId } = alex) => ({
    id, coupleSpaceId, tripId, memoryEntryId, storageKey: id, thumbnailKey: `${id}-t`, mimeType: "image/webp", sizeBytes: 1, width: 1200, height: 800, takenAt: at && new Date(`${at}:00Z`),
  });
  const addPhotos = (...rows: ReturnType<typeof row>[]) => db.mediaAsset.createMany({ data: rows });
  const yearOf = (year: number, who = alex) => getYearFor(db, who.coupleSpaceId, year, TODAY);
  const photosIn = ({ trips }: YearBook) =>
    trips.flatMap((trip) => trip.days.flatMap((day) => [...day.memories.flatMap((m) => m.rows), ...day.photos].flatMap(({ photos }) => photos.map(({ id }) => id))));

  it("gives every trip, memory and photo to the year of its own date, to the minute", async () => {
    await addTrip("new-year", "2026-12-30", "2027-01-02");
    await addMemory("last", "new-year", "2026-12-31T23:59");
    await addMemory("first", "new-year", "2027-01-01T00:00");
    await addPhotos(row("p-last", "new-year", "2026-12-31T23:59"), row("p-first", "new-year", "2027-01-01T00:00"), row("p-none", "new-year", null));

    const [old, fresh] = [await yearOf(2026), await yearOf(2027)];
    expect(old).toMatchObject({ until: null, counts: { trips: 1, daysAway: 2, memories: 1, photos: 1 }, undated: [{ id: "new-year", photos: 1 }] });
    expect(old.months).toMatchObject([{ month: "2026-12", stops: [{ memories: { items: [{ title: "About last" }] }, photos: { items: [{ id: "p-last", tripTitle: "Trip new-year" }] } }] }]);
    expect(fresh).toMatchObject({ until: TODAY, counts: { trips: 1, daysAway: 2, memories: 1, photos: 1 } });
    expect(fresh.months).toMatchObject([{ month: "2027-01", stops: [{ memories: { items: [{ id: "first" }] }, photos: { items: [{ id: "p-first" }] } }] }]);
    expect((await yearOf(2025)).months).toEqual([]);
  });

  it("knows nothing of another book", async () => {
    await addTrip("theirs", "2026-04-01", "2026-04-05", stranger);
    await addMemory("secret", "theirs", "2026-04-02T10:00");
    await addPhotos(row("p-theirs", "theirs", "2026-04-02T10:00", "secret", stranger), row("p-undated", "theirs", null, null, stranger));
    expect((await yearOf(2026, stranger)).counts).toEqual({ trips: 1, daysAway: 5, memories: 1, photos: 1 });

    expect(await yearOf(2026)).toMatchObject({ counts: { trips: 0, daysAway: 0, memories: 0, photos: 0 }, months: [], spans: [], undated: [], noDates: [] });
    expect(await listYearsFor(db, alex.coupleSpaceId, TODAY)).toEqual([]);
    const book = await getYearBookFor(db, alex, 2026, TODAY);
    expect(book).toEqual({ year: 2026, people: ["User A", "Sam"], trips: [], photoCount: 0, missing: { memories: 0, photos: 0 } });
    expect(isEmptyYearBook(book)).toBe(true);
    expect((await getDashboardFor(db, alex.coupleSpaceId, TODAY)).lookBack).toBeNull();
    expect((await getDashboardFor(db, stranger.coupleSpaceId, TODAY)).lookBack).not.toBeNull();
  });

  it("offers the years of trips, of memories and of photos", async () => {
    await addTrip("t", "2024-05-01");
    await addMemory("m", "t", "2022-01-01T00:00");
    await addPhotos(row("p", "t", "2020-12-31T23:59"), row("undated", "t", null));
    expect(await listYearsFor(db, alex.coupleSpaceId, TODAY)).toEqual([2024, 2022, 2020]);
  });

  it("offers the year on the home page only around New Year, also if it has nothing but one photo or one memory", async () => {
    await addTrip("t", null);
    await addPhotos(row("p", "t", "2026-07-01T10:00"));
    const lookBackOn = async (today: string) => (await getDashboardFor(db, alex.coupleSpaceId, today)).lookBack;
    expect(await lookBackOn("2026-12-26")).toEqual({ year: 2026, spans: [] });
    expect(await lookBackOn("2026-12-25")).toBeNull();
    expect(await lookBackOn("2028-01-15")).toBeNull(); // 2027 has nothing
    await addMemory("m", "t", "2027-07-01T10:00");
    expect(await lookBackOn("2028-01-15")).toEqual({ year: 2027, spans: [] });
  });

  it("shows the memories that the other one loves first, and not those with only a few words from them", async () => {
    await addTrip("t", "2026-04-01", "2026-04-09");
    for (const day of [1, 2, 3, 4]) await addMemory(`m${day}`, "t", `2026-04-0${day}T10:00`);
    const shown = async () => (await yearOf(2026)).months[0].stops[0].memories.items.map(({ id }) => id);
    await db.memorySide.create({ data: { memoryEntryId: "m4", userId: sam.userId, heart: false, content: "I was tired" } });
    expect(await shown()).toEqual(["m1", "m2", "m3"]);
    await db.memorySide.updateMany({ data: { heart: true } });
    expect(await shown()).toEqual(["m1", "m2", "m4"]);
  });

  it("shows the photos with the most hearts first, whoever gave them", async () => {
    await addTrip("t", "2026-04-01", "2026-04-09");
    await addMemory("m", "t", "2026-04-01T10:00");
    await addPhotos(...Array.from({ length: 9 }, (_, i) => row(`p${i + 1}`, "t", `2026-04-0${i + 1}T10:00`, i === 7 ? "m" : null)));
    await setPhotoHeartsFor(db, alex, ["p9", "p5"], true);
    await setPhotoHeartsFor(db, sam, ["p9"], true);
    const { stops } = (await yearOf(2026)).months[0];
    expect(stops[0].photos.items.map(({ id, hearts }) => [id, hearts.length])).toEqual([["p5", 1], ["p8", 0], ["p9", 2]]); // p8 belongs to a memory
  });

  describe("the book", () => {
    it("has trip after trip, and of each only what is from this year", async () => {
      await addTrip("new-year", "2026-12-30", "2027-01-02", alex, "To the sea");
      await addTrip("spring", "2026-04-01", "2026-04-05");
      await addTrip("no-entries", "2026-06-01");
      await addTrip("ahead", "2027-03-01");
      await addMemory("sea", "new-year", "2026-12-31T18:00");
      await addMemory("sunrise", "new-year", "2027-01-01T06:50");
      await addMemory("tickets", "spring", "2026-02-01T12:00");
      await addPhotos(row("p1", "new-year", "2026-12-31T18:00", "sea"), row("p2", "new-year", "2027-01-01T07:00"), row("p3", "spring", "2026-04-02T09:00"), row("p4", "spring", null));

      const book = await getYearBookFor(db, alex, 2026, TODAY);
      expect(book.people).toEqual(["User A", "Sam"]);
      expect(book.trips.map((trip) => [trip.title, trip.description, trip.startDate, trip.endDate, trip.days.map((day) => [day.day, day.number, day.memories.map((m) => m.title)])])).toEqual([
        ["Trip spring", null, "2026-04-01", "2026-04-05", [["2026-02-01", null, ["About tickets"]], ["2026-04-02", 2, []]]],
        ["Trip no-entries", null, "2026-06-01", null, []],
        ["Trip new-year", "To the sea", "2026-12-30", "2027-01-02", [["2026-12-31", 2, ["About sea"]]]],
      ]);
      expect(photosIn(book)).toEqual(["p3", "p1"]);
      expect(isEmptyYearBook(book)).toBe(false);
      expect((await getYearBookFor(db, alex, 2027, TODAY)).trips.map((trip) => [trip.id, trip.days.map((day) => day.number)])).toEqual([["new-year", [3]]]);
    });

    it("shows the cover of a trip only if the story does not show it anyway", async () => {
      await addTrip("t", "2026-04-01", "2026-04-05");
      await addMemory("m", "t", "2026-04-01T10:00");
      await addPhotos(row("told", "t", "2026-04-01T10:00", "m"), row("loose", "t", "2026-04-02T10:00"), row("undated", "t", null), row("old", "t", "2020-04-02T10:00", "m"));
      const withCover = async (coverMediaId: string | null) => {
        await db.trip.update({ where: { id: "t" }, data: { coverMediaId } });
        const book = await getYearBookFor(db, alex, 2026, TODAY);
        return [book.trips[0].cover?.photos[0].id ?? null, photosIn(book)];
      };
      expect(await withCover("told")).toEqual([null, ["told", "loose"]]);
      expect(await withCover("loose")).toEqual(["loose", ["told"]]);
      expect(await withCover("undated")).toEqual(["undated", ["told", "loose"]]);
      expect(await withCover("old")).toEqual(["old", ["told", "loose"]]); // its memory is in the book, but the photo is from another year
      expect(await withCover(null)).toEqual([null, ["told", "loose"]]);
    });

    it("is not empty with a cover alone, but it is with nothing except names of trips", async () => {
      await addTrip("t", "2026-04-01", "2026-04-05");
      await addPhotos(row("undated", "t", null));
      const isEmpty = async () => isEmptyYearBook(await getYearBookFor(db, alex, 2026, TODAY));
      expect(await isEmpty()).toBe(true);
      await db.trip.update({ where: { id: "t" }, data: { coverMediaId: "undated" } });
      expect(await isEmpty()).toBe(false);
    });

    it("can have only photos with hearts, and the trips of the others stay with their memories", async () => {
      await addTrip("t", "2026-04-01", "2026-04-05");
      await addTrip("undated", null);
      await addMemory("m", "t", "2026-04-01T10:00");
      await addPhotos(row("none", "t", "2026-04-01T10:00"), row("one", "t", "2026-04-02T10:00"), row("both", "t", "2026-04-03T10:00"), row("other", "undated", "2026-05-01T10:00"));
      await setPhotoHeartsFor(db, alex, ["both"], true);
      await setPhotoHeartsFor(db, sam, ["both", "one"], true);
      const bookWith = (hearts?: "any" | "both") => getYearBookFor(db, alex, 2026, TODAY, hearts);
      expect(photosIn(await bookWith())).toEqual(["none", "one", "both", "other"]);
      expect(photosIn(await bookWith("any"))).toEqual(["one", "both"]);
      const both = await bookWith("both");
      expect([photosIn(both), both.photoCount, both.trips.map(({ id }) => id)]).toEqual([["both"], 1, ["t"]]);
      expect(both.trips[0].days[0].memories[0].title).toBe("About m");
    });

    it("says what does not fit, and keeps what has a heart", async () => {
      await addTrip("t", "2026-04-01", "2026-04-05");
      const two = (n: number) => String(n).padStart(2, "0");
      const at = (i: number) => `2026-04-01T${two(Math.floor(i / 60))}:${two(i % 60)}`;
      await db.memoryEntry.createMany({ data: Array.from({ length: MAX_BOOK_MEMORIES + 3 }, (_, i) => ({ id: `m${i}`, tripId: "t", title: `${i}`, content: "x", happenedAt: new Date(`${at(i)}:00Z`) })) });
      await addPhotos(...Array.from({ length: MAX_BOOK_PHOTOS + 5 }, (_, i) => row(`p${i}`, "t", at(i))), row("p-evening", "t", "2026-04-05T20:00"));
      const [lastMemory, lastPhoto] = [`m${MAX_BOOK_MEMORIES + 2}`, `p${MAX_BOOK_PHOTOS + 4}`];
      await db.memorySide.create({ data: { memoryEntryId: lastMemory, userId: sam.userId, heart: true } });
      await setPhotoHeartsFor(db, sam, [lastPhoto], true);

      const book = await getYearBookFor(db, alex, 2026, TODAY);
      expect(book).toMatchObject({ photoCount: MAX_BOOK_PHOTOS + 6, missing: { memories: 3, photos: 6 } });
      const memories = book.trips[0].days.flatMap((day) => day.memories.map(({ id }) => id));
      expect([memories.length, memories.at(-1), memories.at(-2)]).toEqual([MAX_BOOK_MEMORIES, lastMemory, `m${MAX_BOOK_MEMORIES - 2}`]);
      const photos = photosIn(book);
      // The last day has its photo too, although the first day alone would fill the book.
      expect([photos.length, ...photos.slice(-3)]).toEqual([MAX_BOOK_PHOTOS, `p${MAX_BOOK_PHOTOS - 3}`, lastPhoto, "p-evening"]);
    });
  });
});
