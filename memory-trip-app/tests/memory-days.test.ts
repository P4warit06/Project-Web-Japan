// The home page looks at today: memories of this day in earlier years, the days to the next trip, and the trip
// a new memory goes to. The dates are the point here, so every edge of the calendar has a test.
import { beforeEach, describe, expect, it } from "vitest";
import { getDashboardFor } from "@/features/dashboard/core";
import { addDays, chooseMemories, daysBetween, tripDays, tripForMemory, tripForWish, yearsEarlier, yearWindows } from "@/features/dashboard/days";
import type { PastMemory } from "@/features/dashboard/types";
import { createT } from "@/lib/i18n";
import { countLabel } from "@/components/format";
import { todayIn } from "@/lib/time-zone";
import { resetDb, seedTwoCouples, testDb } from "./support/db";

describe("counting in days", () => {
  it("knows months, leap years and New Year", () => {
    expect(addDays("2026-12-29", 3)).toBe("2027-01-01");
    expect(addDays("2027-01-01", -3)).toBe("2026-12-29");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(daysBetween("2026-12-29", "2027-01-21")).toBe(23);
    expect(daysBetween("2028-02-28", "2028-03-01")).toBe(2);
  });

  it("goes back by years, and 29 February becomes 1 March where there is none", () => {
    expect(yearsEarlier("2027-01-01", 1)).toBe("2026-01-01");
    expect(yearsEarlier("2028-02-29", 4)).toBe("2024-02-29");
    expect(yearsEarlier("2028-02-29", 1)).toBe("2027-03-01");
  });
});

describe("the windows in earlier years", () => {
  it("are the day itself and three days on either side", () => {
    expect(yearWindows("2026-06-15")[0]).toEqual({
      yearsAgo: 1, from: "2025-06-12", to: "2025-06-19", dayFrom: "2025-06-15", dayTo: "2025-06-16",
    });
  });

  it("reach over New Year, but never into this year", () => {
    expect(yearWindows("2027-01-01").slice(0, 2)).toMatchObject([
      { yearsAgo: 1, from: "2025-12-29", to: "2026-01-05" },
      { yearsAgo: 2, from: "2024-12-29", to: "2025-01-05" },
    ]);
    expect(yearWindows("2026-12-30").slice(0, 2)).toMatchObject([
      { yearsAgo: 1, from: "2025-12-27", to: "2026-01-01" }, // not 3 January 2026
      { yearsAgo: 2, from: "2024-12-27", to: "2025-01-03" },
    ]);
  });
});

const past = (id: string, happenedAt: string, yearsAgo: number, more: Partial<PastMemory> = {}): PastMemory => ({
  id, happenedAt, yearsAgo, onTheDay: true, photo: null, tripId: "t", tripTitle: "T", title: id, content: "", ...more,
});
const photo = { thumbUrl: "t", fullUrl: "f", width: 4, height: 3 };

describe("choosing memories", () => {
  const ids = (found: PastMemory[]) => chooseMemories(found)?.memories.map((m) => m.id);

  it("gives nothing for nothing", () => {
    expect(chooseMemories([])).toBeNull();
  });

  it("takes those near the day only if the day itself has none", () => {
    const near = past("near", "2025-06-14T10:00", 1, { onTheDay: false, photo });
    const day = past("day", "2020-06-15T10:00", 6);
    expect(chooseMemories([near, day])).toMatchObject({ onTheDay: true, memories: [{ id: "day" }] });
    expect(chooseMemories([near])).toMatchObject({ onTheDay: false, memories: [{ id: "near" }] });
  });

  it("shows all three of one year in the order of the day", () => {
    expect(ids([past("c", "2025-06-15T20:00", 1, { photo }), past("a", "2025-06-15T08:00", 1), past("b", "2025-06-15T12:00", 1)])).toEqual(["a", "b", "c"]);
  });

  it("gives every year its turn before a year gets a second one, the latest years first", () => {
    const lastYear = ["08", "10", "12", "14"].map((h) => past(`1-${h}`, `2025-06-15T${h}:00`, 1));
    expect(ids([...lastYear, past("5", "2021-06-15T10:00", 5)])).toEqual(["1-08", "1-10", "5"]);
    expect(ids([...lastYear, past("2", "2024-06-15T10:00", 2), past("3", "2023-06-15T10:00", 3), past("5", "2021-06-15T10:00", 5)])).toEqual(["1-08", "2", "3"]);
  });

  it("prefers one with a photo within a year", () => {
    const more = [past("2", "2024-06-15T10:00", 2), past("3", "2023-06-15T10:00", 3)];
    expect(ids([past("plain", "2025-06-15T08:00", 1), past("photo", "2025-06-15T20:00", 1, { photo }), ...more])).toEqual(["photo", "2", "3"]);
  });
});

// As the app lists them: the latest start first, those without a date last.
const trip = (id: string, startDate: string | null, endDate: string | null = null) => ({ id, title: id, startDate, endDate });

describe("the days to a trip", () => {
  const tokyo = trip("tokyo", "2027-01-21", "2027-01-25");
  const on = (today: string, trips = [tokyo]) => tripDays(trips, today);

  it("counts down, then counts the days of the trip, then is quiet", () => {
    expect(on("2026-12-29")).toEqual({ id: "tokyo", title: "tokyo", state: "ahead", days: 23 });
    expect(on("2027-01-20")).toMatchObject({ state: "ahead", days: 1 });
    expect(on("2027-01-21")).toMatchObject({ state: "now", day: 1, days: 5 });
    expect(on("2027-01-22")).toMatchObject({ state: "now", day: 2, days: 5 });
    expect(on("2027-01-25")).toMatchObject({ state: "now", day: 5, days: 5 });
    expect(on("2027-01-26")).toBeNull();
  });

  it("counts only the first day of a trip without an end", () => {
    const open = [trip("open", "2027-01-21")];
    expect(on("2027-01-21", open)).toMatchObject({ state: "now", day: 1, days: 1 });
    expect(on("2027-01-22", open)).toBeNull();
  });

  it("takes the nearest of several, and the one that is going on before the next", () => {
    const trips = [trip("may", "2027-05-01"), tokyo, trip("new year", "2026-12-30", "2027-01-02"), trip("someday", null)];
    expect(on("2026-12-29", trips)).toMatchObject({ id: "new year", days: 1 });
    expect(on("2027-01-01", trips)).toMatchObject({ id: "new year", state: "now", day: 3, days: 4 });
    expect(on("2027-01-03", trips)).toMatchObject({ id: "tokyo", state: "ahead" });
  });

  it("of two at once shows the side trip, and the long one again when it is over", () => {
    const trips = [trip("nara", "2027-04-05", "2027-04-06"), trip("japan", "2027-04-01", "2027-04-20")];
    expect(on("2027-04-06", trips)).toMatchObject({ id: "nara", day: 2 });
    expect(on("2027-04-07", trips)).toMatchObject({ id: "japan", day: 7, days: 20 });
  });

  it("has nothing to say without trips or dates", () => {
    expect(on("2027-01-01", [])).toBeNull();
    expect(on("2027-01-01", [trip("someday", null), trip("only an end", null, "2027-02-01")])).toBeNull();
  });
});

describe("the trip a new memory goes to, and the one a wish goes into", () => {
  type Trips = ReturnType<typeof trip>[];
  const of = (today: string, ...trips: Trips) => tripForMemory(trips, today)?.id;
  const next = trip("next", "2027-01-21", "2027-01-25");
  const after = trip("after next", "2027-05-01");
  const last = trip("last", "2026-03-28", "2026-04-03");
  const older = trip("older", "2025-11-14");
  const undated = trip("undated", null);

  it("is the one that is going on, otherwise the one that began last", () => {
    expect(of("2027-01-22", after, next, last, older, undated)).toBe("next");
    expect(of("2026-12-29", after, next, last, older, undated)).toBe("last");
  });
  it("is one without a date if none has begun, and the nearest one if all are still to come", () => {
    expect(of("2025-01-01", after, next, undated)).toBe("undated");
    expect(of("2025-01-01", after, next)).toBe("next");
    expect(of("2025-01-01")).toBeUndefined();
  });
  it("for a wish it is the one that is going on, the next one, one without a date, or the last one", () => {
    const wish = (today: string, ...trips: Trips) => tripForWish(trips, today)?.id;
    expect(wish("2027-01-22", after, next, last, undated)).toBe("next");
    expect(wish("2026-12-29", after, next, last, undated)).toBe("next");
    expect(wish("2027-06-01", after, next, last, undated)).toBe("undated");
    expect(wish("2027-06-01", after, next, last)).toBe("after next");
    expect(wish("2027-06-01")).toBeUndefined();
  });
});

describe("how long ago", () => {
  it("is right in both languages", () => {
    expect([1, 3].map((n) => countLabel(createT("en"), "en", "yearsAgo", n))).toEqual(["One year ago", "3 years ago"]);
    expect([1, 3].map((n) => countLabel(createT("th"), "th", "yearsAgo", n))).toEqual(["1 ปีก่อน", "3 ปีก่อน"]);
  });
});

describe("the home page's data", () => {
  const db = testDb();
  let s: Awaited<ReturnType<typeof seedTwoCouples>>;

  beforeEach(async () => {
    await resetDb(db);
    s = await seedTwoCouples(db);
    await db.memoryEntry.deleteMany();
  });

  const remember = (title: string, happenedAt: string, tripId = s.a.trip.id) =>
    db.memoryEntry.create({ data: { tripId, title, content: "text", happenedAt: new Date(`${happenedAt}:00Z`) } });
  const dayOf = async (today: string) => (await getDashboardFor(db, s.a.space.id, today)).memoryDay;
  const titles = async (today: string) => (await dayOf(today))?.memories.map((m) => m.title);

  it("finds the whole day, from midnight to 23:59, whatever the time zone", async () => {
    await remember("before", "2025-12-28T23:59");
    await remember("first", "2025-12-29T00:00");
    await remember("late", "2025-12-29T23:30");
    await remember("after", "2025-12-30T00:00");
    expect(await dayOf("2026-12-29")).toMatchObject({
      onTheDay: true,
      memories: [
        { title: "first", yearsAgo: 1, happenedAt: "2025-12-29T00:00:00.000Z" },
        { title: "late", yearsAgo: 1, happenedAt: "2025-12-29T23:30:00.000Z", tripTitle: "Trip A", photo: null },
      ],
    });
  });

  it("asks for the day of the person who looks: at 23:30 in Bangkok it is tomorrow in Tokyo", async () => {
    await remember("29th", "2025-12-29T12:00");
    await remember("30th", "2025-12-30T12:00");
    const lateInBangkok = new Date("2026-12-29T16:30:00Z");
    expect(await titles(todayIn("Asia/Bangkok", lateInBangkok))).toEqual(["29th"]);
    expect(await titles(todayIn("Asia/Tokyo", lateInBangkok))).toEqual(["30th"]);
  });

  it("looks three days around when the day has none, and shows nothing at four", async () => {
    await remember("near", "2024-06-12T00:00");
    expect(await dayOf("2026-06-15")).toMatchObject({ onTheDay: false, memories: [{ title: "near", yearsAgo: 2 }] });
    expect(await dayOf("2026-06-09")).toMatchObject({ onTheDay: false });
    expect(await dayOf("2026-06-16")).toBeNull();
    expect(await dayOf("2026-06-08")).toBeNull();
  });

  it("never shows a memory of this year", async () => {
    await remember("today", "2026-12-30T10:00");
    await remember("in January", "2026-01-02T10:00");
    expect(await dayOf("2026-12-30")).toBeNull();
    expect(await titles("2027-01-02")).toEqual(["in January"]);
  });

  it("knows on 1 January that the days before were a year ago, not two", async () => {
    await remember("two days ago", "2026-12-30T10:00");
    await remember("a year ago", "2025-12-30T10:00");
    expect(await dayOf("2027-01-01")).toMatchObject({ onTheDay: false, memories: [{ title: "a year ago", yearsAgo: 1 }] });
  });

  it("shows a 29 February on the 28th in other years, and on the 29th in leap years", async () => {
    await remember("leap day", "2024-02-29T10:00");
    expect(await dayOf("2027-02-28")).toMatchObject({ onTheDay: true, memories: [{ title: "leap day", yearsAgo: 3 }] });
    expect(await dayOf("2027-03-01")).toMatchObject({ onTheDay: false });
    expect(await dayOf("2028-02-28")).toMatchObject({ onTheDay: false });
    expect(await dayOf("2028-02-29")).toMatchObject({ onTheDay: true, memories: [{ title: "leap day", yearsAgo: 4 }] });
  });

  it("brings the first photo and only the beginning of a long text", async () => {
    const memory = await remember("long", "2025-06-15T10:00");
    await db.memoryEntry.update({ where: { id: memory.id }, data: { content: "ก".repeat(5000) } });
    const file = (id: string, createdAt: string) => ({
      id, coupleSpaceId: s.a.space.id, tripId: s.a.trip.id, memoryEntryId: memory.id, storageKey: id, thumbnailKey: `${id}-t`,
      mimeType: "image/webp", sizeBytes: 1, width: 40, height: 30, createdAt: new Date(createdAt),
    });
    await db.mediaAsset.createMany({ data: [file("second", "2025-06-15T12:00:00Z"), file("first", "2025-06-15T11:00:00Z")] });
    const [shown] = (await dayOf("2026-06-15"))!.memories;
    expect(shown.photo).toEqual({ thumbUrl: "/api/media/first?size=thumb", fullUrl: "/api/media/first", width: 40, height: 30 });
    expect(shown.content).toHaveLength(400);
  });

  it("shows at most three, from several trips and years", async () => {
    const other = await db.trip.create({ data: { coupleSpaceId: s.a.space.id, title: "Other" } });
    for (const year of [2021, 2022, 2023, 2024, 2025]) await remember(String(year), `${year}-06-15T10:00`, year % 2 ? other.id : s.a.trip.id);
    expect(await titles("2026-06-15")).toEqual(["2025", "2024", "2023"]);
  });

  it("sends a new memory to the trip that began last, not to the one still to come", async () => {
    const date = (day: string) => new Date(`${day}T00:00:00Z`);
    const create = (title: string, start: string, end: string) =>
      db.trip.create({ data: { coupleSpaceId: s.a.space.id, title, startDate: date(start), endDate: date(end) } });
    const osaka = await create("Osaka", "2025-11-14", "2025-11-16");
    const tokyo = await create("Tokyo", "2027-01-21", "2027-01-25");
    await db.trip.create({ data: { coupleSpaceId: s.b.space.id, title: "Theirs", startDate: date("2026-12-28"), endDate: date("2026-12-31") } });

    const before = await getDashboardFor(db, s.a.space.id, "2026-12-29");
    expect(before.memoryTripId).toBe(osaka.id);
    expect(before.tripDays).toEqual({ id: tokyo.id, title: "Tokyo", state: "ahead", days: 23 });
    const during = await getDashboardFor(db, s.a.space.id, "2027-01-22");
    expect(during.memoryTripId).toBe(tokyo.id);
    expect(during.tripDays).toMatchObject({ state: "now", day: 2, days: 5 });
  });

  it("is empty for an empty book", async () => {
    await db.trip.deleteMany();
    expect(await getDashboardFor(db, s.a.space.id, "2026-12-29")).toMatchObject({
      counts: { trips: 0, places: 0, memories: 0 }, tripDays: null, memoryTripId: null, memoryDay: null,
    });
  });
});
