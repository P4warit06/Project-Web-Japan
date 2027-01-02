// The plan for each day of a trip (M12.1): which days it has, who may change it, and its limits.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { parseForm } from "@/features/common/form";
import { deletePlaceFor } from "@/features/places/core";
import { createPlanItemFor, deletePlanItemFor, getPlanFor, updatePlanItemFor } from "@/features/plan/core";
import { addDays, arrangePlan, everyDay, isTripDay, MAX_SHOWN_DAYS, movedBy } from "@/features/plan/days";
import { createPlanItemSchema, updatePlanItemSchema } from "@/features/plan/schema";
import { MAX_PLAN_ITEMS, type PlanItemDTO, type PlanItemInput } from "@/features/plan/types";
import { deleteTripFor, updateTripFor } from "@/features/trips/core";
import { createPrismaClient } from "@/lib/db-client";
import { messages } from "@/lib/i18n";
import { addPartner, resetDb, seedTwoCouples, testDb } from "./support/db";

const trip = (startDate: string | null, endDate: string | null = null) => ({ startDate, endDate });
const line = (id: string, day: string | null = null, startsAt: number | null = null): PlanItemDTO => ({
  id, tripId: "t", day, startsAt, title: id, note: null, place: null,
});
const ids = (items: { id: string }[]) => items.map((item) => item.id);

describe("the days of a trip", () => {
  it("are all days from start to end, also over the end of a month and 29 February", () => {
    expect(everyDay(trip("2028-02-28", "2028-03-01"))).toEqual(["2028-02-28", "2028-02-29", "2028-03-01"]);
  });
  it("are none without a start, and a single one without an end", () => {
    expect(everyDay(trip(null))).toEqual([]);
    expect(everyDay(trip(null, "2027-04-05"))).toEqual([]);
    expect(everyDay(trip("2027-04-03"))).toEqual(["2027-04-03"]);
    expect(isTripDay(trip(null, "2027-04-05"), "2027-04-05")).toBe(false);
    expect(isTripDay(trip("2027-04-03"), "2027-04-03")).toBe(true);
    expect(isTripDay(trip("2027-04-03"), "2027-04-04")).toBe(false);
  });
  it("are not listed one by one for a trip that is longer than a month", () => {
    expect(everyDay(trip("2027-01-01", "2027-01-31"))).toHaveLength(MAX_SHOWN_DAYS);
    expect(everyDay(trip("2027-01-01", "2027-02-01"))).toBeNull();
    expect(everyDay(trip("0100-01-01", "9999-12-31"))).toBeNull();
  });
});

describe("by how many days a trip has moved", () => {
  const moved = (from: [string | null, string?], to: [string | null, string?]) => movedBy(trip(...from), trip(...to));

  it("counts when both ends move the same way, also over the end of a year", () => {
    expect(moved(["2027-04-03", "2027-04-05"], ["2027-04-10", "2027-04-12"])).toBe(7);
    expect(moved(["2027-01-02", "2027-01-05"], ["2026-12-31", "2027-01-03"])).toBe(-2);
    expect(moved(["2027-04-03", "2027-04-05"], ["2027-04-10", "2027-04-15"])).toBe(7); // and became longer
    expect(moved(["2027-04-03"], ["2027-04-04"])).toBe(1);
    expect([addDays("2028-02-28", 2), addDays("2027-01-01", -1)]).toEqual(["2028-03-01", "2026-12-31"]);
  });
  it("is nothing when the trip only becomes longer or shorter, or has no dates before or after", () => {
    expect(moved(["2027-04-03", "2027-04-05"], ["2027-04-01", "2027-04-05"])).toBe(0);
    expect(moved(["2027-04-03", "2027-04-05"], ["2027-04-03", "2027-04-09"])).toBe(0);
    expect(moved(["2027-04-03", "2027-04-05"], ["2027-04-02", "2027-04-06"])).toBe(0);
    expect(moved([null], ["2027-04-03"])).toBe(0);
    expect(moved(["2027-04-03"], [null])).toBe(0);
  });
});

describe("what stands on which day", () => {
  const dates = trip("2027-04-03", "2027-04-05");

  it("puts lines with a time first, by time, then the others in the order they were added", () => {
    const items = [line("c", "2027-04-04"), line("b", "2027-04-04", 1439), line("d", "2027-04-04"), line("a", "2027-04-04", 0)];
    const { days } = arrangePlan(dates, items, "2026-12-29");
    expect(days.map((d) => [d.day, d.number, ids(d.items)])).toEqual([
      ["2027-04-03", 1, []],
      ["2027-04-04", 2, ["a", "b", "c", "d"]],
      ["2027-04-05", 3, []],
    ]);
  });

  it("never loses a line: those outside the dates come back, by day, and ideas apart", () => {
    const items = [line("late", "2027-05-01"), line("idea", null, 600), line("early", "2027-04-02", 60), line("in", "2027-04-03")];
    const plan = arrangePlan(dates, items, "2026-12-29");
    expect([ids(plan.outside), ids(plan.ideas), ids(plan.days[0].items)]).toEqual([["early", "late"], ["idea"], ["in"]]);
    const noDates = arrangePlan(trip(null), items, "2026-12-29");
    expect([noDates.days, ids(noDates.outside), ids(noDates.ideas)]).toEqual([[], ["early", "in", "late"], ["idea"]]);
  });

  it("shows only the planned days and today on a very long trip, with their numbers", () => {
    const items = [line("b", "2030-01-01"), line("a", "2027-01-02"), line("a2", "2027-01-02"), line("out", "2026-12-31")];
    const long = trip("2027-01-01", "2030-12-31");
    expect(arrangePlan(long, items, "2028-01-01").days.map((d) => [d.day, d.number, ids(d.items)])).toEqual([
      ["2027-01-02", 2, ["a", "a2"]],
      ["2028-01-01", 366, []],
      ["2030-01-01", 1097, ["b"]],
    ]);
    expect(arrangePlan(long, [], "2026-01-01")).toEqual({ days: [], outside: [], ideas: [] });
  });
});

describe("the form", () => {
  const parse = (fields: Record<string, string>) => {
    const form = new FormData();
    for (const [name, value] of Object.entries({ tripId: "t1", title: "Ramen", ...fields })) form.set(name, value);
    return parseForm(createPlanItemSchema, form);
  };
  const errors = (fields: Record<string, string>) => {
    const parsed = parse(fields);
    return parsed.ok ? {} : parsed.state.fieldErrors;
  };

  it("needs only a title", () => {
    expect(parse({ title: "  Ramen ", day: "", startsAt: "", placeId: "", note: " " })).toEqual({
      ok: true,
      data: { tripId: "t1", title: "Ramen", day: null, startsAt: null, placeId: null, note: null },
    });
    expect(errors({ title: "  " })).toEqual({ title: "errors.required" });
  });
  it("counts minutes from midnight, from 00:00 to 23:59", () => {
    expect(parse({ startsAt: "00:00" })).toMatchObject({ data: { startsAt: 0 } });
    expect(parse({ startsAt: "09:05" })).toMatchObject({ data: { startsAt: 545 } });
    expect(parse({ startsAt: "23:59" })).toMatchObject({ data: { startsAt: 1439 } });
    for (const startsAt of ["24:00", "9:05", "12:60", "-1:00", "noon"]) expect(errors({ startsAt })).toEqual({ startsAt: "errors.invalid" });
  });
  it("refuses days that do not exist or have a time, and ids that are none", () => {
    for (const day of ["2027-02-29", "2027-4-3", "2027-04-03T10:00", "today"]) expect(errors({ day })).toEqual({ day: "errors.invalid" });
    expect(errors({ placeId: "../x" })).toEqual({ placeId: "errors.invalid" });
    expect(parseForm(updatePlanItemSchema, new FormData()).ok).toBe(false);
  });
  it("limits title and note", () => {
    expect(parse({ title: "ก".repeat(120), note: "ก".repeat(1000) }).ok).toBe(true);
    expect(errors({ title: "x".repeat(121), note: "x".repeat(1001) })).toEqual({ title: "errors.tooLong", note: "errors.tooLong" });
  });
});

describe("the database", () => {
  const db = testDb();
  const second = createPrismaClient(process.env.TEST_DATABASE_URL!); // the partner's own connection
  afterAll(() => second.$disconnect());

  type Seed = Awaited<ReturnType<typeof seedTwoCouples>>;
  let s: Seed;
  let space: string;
  let tripId: string;
  const input = (more: Partial<PlanItemInput> = {}): PlanItemInput => ({
    title: "Ramen", note: null, day: null, startsAt: null, placeId: null, ...more,
  });
  const setDates = (start: string | null, end: string | null) =>
    updateTripFor(db, space, tripId, {
      title: "Trip A", description: null, startDate: start ? new Date(start) : null, endDate: end ? new Date(end) : null,
    });
  const items = async () => (await getPlanFor(db, space, tripId))!.items;
  /** Saves a line and gives its id. */
  const add = async (more: Partial<PlanItemInput> = {}) => {
    expect(await createPlanItemFor(db, space, tripId, input(more))).toBeNull();
    return (await items()).at(-1)!.id;
  };

  beforeEach(async () => {
    await resetDb(db);
    s = await seedTwoCouples(db);
    space = s.a.space.id;
    tripId = s.a.trip.id;
    await setDates("2027-04-03", "2027-04-05");
  });

  it("saves, changes and moves a line, with everything the page needs", async () => {
    const id = await add({ title: "Shrine", day: "2027-04-03", startsAt: 0, placeId: s.a.place.id, note: "early" });
    const place = { id: s.a.place.id, name: "Place A", address: null, latitude: null, longitude: null };
    expect(await getPlanFor(db, space, tripId)).toMatchObject({
      items: [{ id, tripId, title: "Shrine", day: "2027-04-03", startsAt: 0, note: "early", place }],
      places: [{ id: s.a.place.id, name: "Place A" }],
    });
    expect(await updatePlanItemFor(db, space, id, input({ day: "2027-04-05", startsAt: 1439 }))).toBeNull();
    expect(await items()).toEqual([{ id, tripId, title: "Ramen", day: "2027-04-05", startsAt: 1439, note: null, place: null }]);
    expect(await deletePlanItemFor(db, space, id)).toBe(true);
    expect(await deletePlanItemFor(db, space, id)).toBe(false);
    expect(await items()).toEqual([]);
  });

  it("belongs to both people: the partner sees, changes and deletes the same lines", async () => {
    const sam = await addPartner(db, space);
    const { coupleSpaceId } = await db.coupleMember.findUniqueOrThrow({ where: { userId: sam.id } });
    const id = await add();
    expect((await getPlanFor(second, coupleSpaceId, tripId))!.items).toHaveLength(1);
    expect(await updatePlanItemFor(second, coupleSpaceId, id, input({ title: "Udon" }))).toBeNull();
    expect(await items()).toMatchObject([{ id, title: "Udon" }]);
    expect(await deletePlanItemFor(second, coupleSpaceId, id)).toBe(true);
    expect(await items()).toEqual([]);
  });

  it("is closed to another couple: no reading, adding, changing or deleting", async () => {
    const id = await add({ title: "Secret" });
    const other = s.b.space.id;
    expect(await getPlanFor(db, other, tripId)).toBeNull();
    expect(await createPlanItemFor(db, other, tripId, input())).toBe("errors.notFound");
    expect(await updatePlanItemFor(db, other, id, input())).toBe("errors.notFound");
    expect(await deletePlanItemFor(db, other, id)).toBe(false);
    expect(await items()).toMatchObject([{ id, title: "Secret" }]);
  });

  it("takes only a place of the same trip", async () => {
    const otherTrip = await db.trip.create({ data: { coupleSpaceId: space, title: "Other", places: { create: { name: "Elsewhere" } } }, select: { places: true } });
    const id = await add({ placeId: s.a.place.id });
    for (const placeId of [otherTrip.places[0].id, s.b.place.id, "nothing"]) {
      expect(await createPlanItemFor(db, space, tripId, input({ placeId }))).toBe("plan.noSuchPlace");
      expect(await updatePlanItemFor(db, space, id, input({ placeId }))).toBe("plan.noSuchPlace");
    }
    expect(await items()).toMatchObject([{ id, place: { name: "Place A" } }]);
  });

  it("takes only a day of the trip, or none; the first and the last day count", async () => {
    for (const day of ["2027-04-02", "2027-04-06"]) {
      expect(await createPlanItemFor(db, space, tripId, input({ day }))).toBe("plan.noSuchDay");
    }
    await add({ day: "2027-04-03" });
    const id = await add({ day: "2027-04-05" });
    expect(await updatePlanItemFor(db, space, id, input({ day: "2027-04-06" }))).toBe("plan.noSuchDay");
    expect((await items()).map((item) => item.day)).toEqual(["2027-04-03", "2027-04-05"]);
    await setDates(null, null);
    expect(await createPlanItemFor(db, space, tripId, input({ day: "2027-04-03" }))).toBe("plan.noSuchDay");
  });

  it("lets a line keep its day when the trip becomes shorter, but not go back to it", async () => {
    const id = await add({ day: "2027-04-03" });
    await setDates("2027-04-05", "2027-04-05");
    expect(await updatePlanItemFor(db, space, id, input({ day: "2027-04-03", title: "Still here" }))).toBeNull();
    expect(await updatePlanItemFor(db, space, id, input({ day: "2027-04-04" }))).toBe("plan.noSuchDay");
    expect(await items()).toMatchObject([{ title: "Still here", day: "2027-04-03" }]);
    expect(await updatePlanItemFor(db, space, id, input({ day: "2027-04-05" }))).toBeNull();
    expect(await updatePlanItemFor(db, space, id, input({ day: "2027-04-03" }))).toBe("plan.noSuchDay");
  });

  it("moves with the trip: day 2 is day 2 again, ideas stay ideas, and no other trip is touched", async () => {
    await add({ title: "Day 2", day: "2027-04-04" });
    await add({ title: "Idea" });
    await db.planItem.create({ data: { tripId: s.b.trip.id, title: "Other", day: new Date("2027-04-04") } });
    const days = async () => Object.fromEntries((await db.planItem.findMany()).map((x) => [x.title, x.day?.toISOString() ?? null]));

    await setDates("2028-02-28", "2028-03-01"); // over 29 February
    expect(await days()).toEqual({ "Day 2": "2028-02-29T00:00:00.000Z", Idea: null, Other: "2027-04-04T00:00:00.000Z" });
    await setDates("2027-04-03", "2027-04-05");
    expect(await days()).toMatchObject({ "Day 2": "2027-04-04T00:00:00.000Z" });
    const dates = { title: "x", description: null, startDate: new Date("2029-01-01"), endDate: new Date("2029-01-03") };
    expect(await updateTripFor(db, s.b.space.id, tripId, dates)).toBe(false); // not their trip
    expect(await days()).toMatchObject({ "Day 2": "2027-04-04T00:00:00.000Z" });
  });

  it("keeps the line when its place is deleted, and removes the lines with the trip", async () => {
    const actor = { coupleSpaceId: space, userId: s.a.user.id };
    const id = await add({ placeId: s.a.place.id });
    await deletePlaceFor(db, actor, s.a.place.id);
    expect(await items()).toMatchObject([{ id, title: "Ramen", place: null }]);
    await deleteTripFor(db, actor, tripId);
    expect(await getPlanFor(db, space, tripId)).toBeNull();
    expect(await db.planItem.count()).toBe(0);
  });

  it("ends at the limit, also when both add at the same moment", async () => {
    await db.planItem.createMany({ data: Array.from({ length: MAX_PLAN_ITEMS - 1 }, (_, i) => ({ tripId, title: `${i}` })) });
    const results = await Promise.all(
      [db, second, db, second].map((client) => createPlanItemFor(client, space, tripId, input())),
    );
    expect(results.filter((result) => result === null)).toHaveLength(1);
    expect(results.filter((result) => result === "plan.full")).toHaveLength(3);
    expect(await items()).toHaveLength(MAX_PLAN_ITEMS);
    for (const texts of Object.values(messages)) expect(texts["plan.full"]).toContain(String(MAX_PLAN_ITEMS));
    // A full plan can still be changed, and there is room again after one is deleted.
    const [first] = await items();
    expect(await updatePlanItemFor(db, space, first.id, input({ title: "Changed" }))).toBeNull();
    await deletePlanItemFor(db, space, first.id);
    expect(await createPlanItemFor(db, space, tripId, input())).toBeNull();
  });

  it("does not get stuck while the other person deletes the trip or the place", async () => {
    const actor = { coupleSpaceId: space, userId: s.a.user.id };
    const [id, other] = [await add({ placeId: s.a.place.id }), await add()];
    const withPlace = input({ placeId: s.a.place.id });
    const first = await Promise.all([updatePlanItemFor(db, space, id, withPlace), deletePlaceFor(second, actor, s.a.place.id)]);
    expect([null, "plan.noSuchPlace"]).toContain(first[0]);
    const [deleted, ...rest] = await Promise.all([
      deleteTripFor(second, actor, tripId),
      createPlanItemFor(db, space, tripId, input()),
      updatePlanItemFor(db, space, id, input()),
      deletePlanItemFor(db, space, other),
    ]);
    expect(deleted).not.toBeNull();
    for (const result of rest) expect([null, "errors.notFound", true, false]).toContain(result);
    expect(await db.planItem.count()).toBe(0);
  });
});
