// The demo's data layer is pure, so it is tested without a browser or database.
// These tests also guard the demo's promise: sample data is valid, and the same
// "can't reach another trip's things" rules hold as in the real app.
import { describe, expect, it } from "vitest";
import { stopsOf } from "@/features/bookings/days";
import { MAX_BOOKINGS, type BookingInput } from "@/features/bookings/types";
import { owedIn } from "@/features/budget/owed";
import * as bin from "../demo/src/bin";
import * as d from "../demo/src/data";
import { createSeed } from "../demo/src/seed";
import { matchRoute, parseHash } from "../demo/src/router";
import { parseForm } from "@/features/common/form";
import type { Hearts } from "@/features/media/types";
import { addDays, arrangePlan } from "@/features/plan/days";
import { MAX_PLAN_ITEMS, type PlanItemInput } from "@/features/plan/types";
import { readSearch } from "@/features/search/schema";
import { createTripSchema } from "@/features/trips/schema";

const NOW = "2030-01-01T00:00:00.000Z";
const stamp = (id: string) => ({ id, now: NOW });
const trip = (title = "T"): d.TripInput => ({ title, description: null, startDate: null, endDate: null });

describe("sample data", () => {
  const s = createSeed();

  it("is accepted by the loader (what gets saved can be read back)", () => {
    expect(d.parseState(JSON.parse(JSON.stringify(s)))).not.toBeNull();
  });

  it("only links things that exist", () => {
    const tripIds = new Set(s.trips.map((t) => t.id));
    const memoryIds = new Set(s.memories.map((m) => m.id));
    expect(s.places.every((p) => tripIds.has(p.tripId))).toBe(true);
    expect(s.memories.every((m) => tripIds.has(m.tripId))).toBe(true);
    for (const m of s.media) {
      expect(tripIds.has(m.tripId)).toBe(true);
      if (m.memoryId) expect(memoryIds.has(m.memoryId)).toBe(true);
    }
    for (const line of [...s.packing, ...s.budget, ...s.bookings]) expect(tripIds.has(line.tripId)).toBe(true);
    const people = new Set([null, ...d.DEMO_PEOPLE.map((person) => person.id)]);
    expect(s.packing.every((item) => people.has(item.carrierId))).toBe(true);
    expect(s.media.every((m) => m.lovedBy.every((by) => people.has(by)))).toBe(true);
    for (const t of s.trips) {
      if (t.coverMediaId) expect(s.media.some((m) => m.id === t.coverMediaId && m.tripId === t.id)).toBe(true);
    }
  });

  it("has a trip that is always still to come, about three weeks away", () => {
    const next = createSeed("2028-02-10").trips.find((t) => t.id === "tokyo")!;
    expect([next.startDate, next.endDate]).toEqual(["2028-03-04", "2028-03-08"]);
  });

  it("always has something to count down to and something to look back on", () => {
    for (const today of ["2026-12-29", "2027-01-01", "2027-02-28", "2028-07-15"]) {
      const dash = d.dashboard(createSeed(today), today);
      expect(dash.tripDays).toEqual({ id: "tokyo", title: "โตเกียว ครั้งหน้า", state: "ahead", days: 23 });
      expect(dash.memoryDay?.onTheDay).toBe(true);
      expect(dash.memoryDay?.memories[0]).toMatchObject({ id: "mem-gion-1", yearsAgo: 1 });
      expect(dash.memoryDay?.memories[0].photo?.thumbUrl).toMatch(/m-kyoto-5-thumb\.jpg$/);
    }
  });

  it("has unique ids", () => {
    const all = [...s.trips, ...s.places, ...s.wishes, ...s.memories, ...s.media, ...s.packing, ...s.budget, ...s.bookings].map((x) => x.id);
    expect(new Set(all).size).toBe(all.length);
  });

  it("makes no network references (images are the demo's own files)", () => {
    const own = /^\/(?:[\w-]+\/)*photos\/[a-z0-9-]+\.jpg$/;
    expect(s.media.every((m) => own.test(m.thumbUrl) && own.test(m.fullUrl))).toBe(true);
  });
});

describe("reading", () => {
  const TODAY = "2026-12-29"; // the order of the trips depends on it
  const s = createSeed(TODAY);

  it("lists trips newest first and counts places and memories", () => {
    const list = d.listTrips(s);
    const kyoto = list[1];
    expect(list.map((t) => t.id)).toEqual(["tokyo", "kyoto", "gion", "osaka", "hokkaido"]); // Tokyo is still to come
    expect(kyoto).toMatchObject({ placeCount: 3, memoryCount: 3 });
    expect(kyoto.coverThumbUrl).toBe(s.media.find((m) => m.id === "m-kyoto-1")!.thumbUrl);
    expect(list[3].coverThumbUrl).toBeNull();
  });

  it("puts trips without a start date last", () => {
    const next = d.createTrip(s, trip("No date"), stamp("nd"))!;
    expect(d.listTrips(next).at(-1)!.id).toBe("nd");
  });

  it("returns memories newest first with their photos", () => {
    const [first] = d.listMemories(s);
    expect(first.id).toBe("mem-kyoto-3");
    expect(d.getMemory(s, "mem-kyoto-1")!.media).toHaveLength(2);
    expect(d.getMemory(s, "nope")).toBeNull();
  });

  it("filters the gallery by trip", () => {
    expect(d.listMedia(s, "osaka")).toHaveLength(2);
    expect(d.listMedia(s, "osaka").every((m) => m.tripTitle.length > 0)).toBe(true);
    expect(d.listMedia(s)).toHaveLength(s.media.length);
  });

  it("makes a book of a trip, oldest day first", () => {
    const book = d.getTripBook(s, "kyoto")!;
    expect(book.people).toEqual(["Alex", "Sam"]);
    expect(book.cover!.photos[0].id).toBe("m-kyoto-1");
    expect(book.days.flatMap((day) => day.memories.map((m) => m.id))).toEqual(["mem-kyoto-1", "mem-kyoto-2", "mem-kyoto-3"]);
    expect(book.missing).toEqual({ memories: 0, photos: 0 });
    expect(d.getTripBook(s, "nope")).toBeNull();
  });

  it("builds the dashboard", () => {
    const dash = d.dashboard(s, TODAY);
    expect(dash.counts).toEqual({ trips: 5, places: 9, memories: 7 });
    expect(dash.latestTrips).toHaveLength(3);
    expect(dash.recentMemories).toHaveLength(5);
    expect(dash.memoryTripId).toBe("kyoto"); // the last one that began, not Tokyo
  });
});

describe("search", () => {
  const s = createSeed();
  const search = (params: Record<string, string>) => {
    const { trips, places, memories } = d.search(s, readSearch(params));
    return [trips, places, memories].map((group) => group.items.map((x) => x.id));
  };

  it("finds words in the middle of Thai sentences, in trips, places and memories", () => {
    expect(search({ q: "ราเมง" })).toEqual([[], [], ["mem-kyoto-3"]]);
    expect(search({ q: "ซากุระ" })).toEqual([["kyoto"], [], ["mem-kyoto-2"]]);
    expect(search({ q: "OSAKA ตลาด" })).toEqual([[], [], []]);
    expect(search({ q: "osaka" })).toEqual([[], ["p-dotonbori"], ["mem-osaka-1"]]);
  });

  it("filters memories by tag and mood", () => {
    expect(d.listTags(s)).toEqual(["food", "kyoto", "osaka", "sakura", "shrine", "snow"]);
    expect(search({ tag: "food" })).toEqual([[], [], ["mem-kyoto-3", "mem-osaka-1"]]);
    expect(search({ tag: "food", mood: "tired" })).toEqual([[], [], ["mem-kyoto-3"]]);
    expect(search({ tag: "food", mood: "tired", q: "โอซาก้า" })).toEqual([[], [], []]);
  });

  it("finds wishes by name, address and note, but not when it looks for memories only", () => {
    const wishes = (params: Record<string, string>) => d.search(s, readSearch(params)).wishes.items.map((x) => x.id);
    expect([wishes({ q: "เทชิมะ" }), wishes({ q: "shinjuku" }), wishes({ q: "ยูกาตะ toyooka" })]).toEqual([["wish-teshima"], ["wish-golden-gai"], ["wish-kinosaki"]]);
    expect(wishes({ q: "เทชิมะ", mood: "happy" })).toEqual([]);
  });
});

describe("writing", () => {
  it("never changes the state it was given", () => {
    const s = createSeed();
    const before = JSON.stringify(s);
    d.createTrip(s, trip(), stamp("x"));
    bin.bringBack(bin.deleteTrip(s, "kyoto", stamp("x"))!, "x", NOW);
    bin.bringBack(bin.deleteMemory(s, "mem-kyoto-1", stamp("x"))!.state, "x", NOW);
    d.setCover(s, "kyoto", "m-kyoto-2");
    expect(JSON.stringify(s)).toBe(before);
  });

  it("deleting a trip removes its places, memories and photos", () => {
    const next = bin.deleteTrip(createSeed(), "kyoto", stamp("x"))!;
    expect(next.trips.map((t) => t.id)).toEqual(["tokyo", "osaka", "hokkaido", "gion"]);
    expect(next.places.some((p) => p.tripId === "kyoto")).toBe(false);
    expect(next.memories.some((m) => m.tripId === "kyoto")).toBe(false);
    expect(next.media.some((m) => m.tripId === "kyoto")).toBe(false);
  });

  it("deleting a memory keeps its photos in the trip", () => {
    const { state, tripId } = bin.deleteMemory(createSeed(), "mem-kyoto-1", stamp("x"))!;
    expect(tripId).toBe("kyoto");
    expect(state.memories.some((m) => m.id === "mem-kyoto-1")).toBe(false);
    expect(state.media.find((m) => m.id === "m-kyoto-1")!.memoryId).toBeNull();
  });

  it("deleting the cover photo clears the cover", () => {
    const next = bin.deleteMedia(createSeed(), "m-kyoto-1", stamp("x"))!;
    expect(next.trips.find((t) => t.id === "kyoto")!.coverMediaId).toBeNull();
  });

  it("a cover must be a photo of the same trip", () => {
    const s = createSeed();
    expect(d.setCover(s, "kyoto", "m-osaka-1")).toBeNull();
    expect(d.setCover(s, "kyoto", "m-kyoto-2")!.trips.find((t) => t.id === "kyoto")!.coverMediaId).toBe("m-kyoto-2");
    expect(d.setCover(s, "kyoto", null)!.trips.find((t) => t.id === "kyoto")!.coverMediaId).toBeNull();
  });

  it("a photo cannot join a memory of another trip, or a trip that does not exist", () => {
    const s = createSeed();
    const photo = { ...s.media[0], id: "new" };
    expect(d.addMedia(s, { ...photo, tripId: "osaka", memoryId: "mem-kyoto-1" })).toBeNull();
    expect(d.addMedia(s, { ...photo, tripId: "ghost", memoryId: null })).toBeNull();
    expect(d.addMedia(s, { ...photo, tripId: "kyoto", memoryId: "mem-kyoto-1" })!.media).toHaveLength(s.media.length + 1);
  });

  it("memories and places need an existing trip; unknown ids report not found", () => {
    const s = createSeed();
    const memory: d.MemoryInput = { title: "t", content: "c", happenedAt: new Date("2030-01-01T10:00Z"), mood: null, tags: [] };
    const place: d.PlaceInput = { name: "p", address: null, note: null, latitude: null, longitude: null };
    expect(d.createMemory(s, "ghost", memory, stamp("m"))).toBeNull();
    expect(d.createPlace(s, "ghost", place, stamp("p"))).toBeNull();
    expect(d.updateTrip(s, "ghost", trip())).toBeNull();
    expect(d.updateMemory(s, "ghost", memory)).toBeNull();
    expect(d.updatePlace(s, "ghost", place)).toBeNull();
    expect(d.createMemory(s, "kyoto", memory, stamp("m"))!.memories).toHaveLength(s.memories.length + 1);
  });

  it("stores dates the way the real app does", () => {
    const s = d.createTrip(createSeed(), { ...trip(), startDate: new Date("2030-05-01T00:00:00Z"), endDate: new Date("2030-05-04T00:00:00Z") }, stamp("n"))!;
    expect(s.trips.at(-1)).toMatchObject({ startDate: "2030-05-01", endDate: "2030-05-04" });
  });
});

describe("the plan for each day", () => {
  const today = "2028-02-10"; // Tokyo: 4 to 8 March
  const input = (more: Partial<PlanItemInput> = {}): PlanItemInput => ({
    title: "Udon", note: null, day: null, startsAt: null, placeId: null, ...more,
  });
  const arranged = (s: d.DemoState) => arrangePlan(d.getTrip(s, "tokyo")!, d.listPlan(s, "tokyo"), today);

  it("has sample lines on the days of the trip, one free day, and ideas; places are of the same trip", () => {
    const s = createSeed(today);
    const { days, outside, ideas } = arranged(s);
    expect(days.map((day) => [day.day, day.items.length])).toEqual([
      ["2028-03-04", 2], ["2028-03-05", 3], ["2028-03-06", 2], ["2028-03-07", 0], ["2028-03-08", 2],
    ]);
    expect([outside.length, ideas.length]).toEqual([0, 2]);
    const placed = s.plan.filter((x) => x.placeId);
    expect(placed.length).toBeGreaterThan(0);
    expect(placed.every((x) => s.places.some((p) => p.id === x.placeId && p.tripId === x.tripId))).toBe(true);
    expect(new Set(s.plan.map((x) => x.id)).size).toBe(s.plan.length);
  });

  it("adds, changes and deletes a line without changing the state it was given", () => {
    const s = createSeed(today);
    const before = JSON.stringify(s);
    const added = d.createPlanItem(s, "tokyo", input({ day: "2028-03-07", startsAt: 0, placeId: "p-shibuya" }), stamp("new")) as d.DemoState;
    expect(arranged(added).days[3].items).toMatchObject([{ id: "new", title: "Udon", startsAt: 0, place: { name: "ห้าแยกชิบุยะ" } }]);
    const moved = d.updatePlanItem(added, "new", input({ title: "Soba" }), NOW) as d.DemoState;
    expect(arranged(moved).ideas.at(-1)).toMatchObject({ id: "new", title: "Soba", day: null, place: null });
    expect(d.listPlan(d.deletePlanItem(moved, "new"), "tokyo")).toEqual(d.listPlan(s, "tokyo"));
    expect(JSON.stringify(s)).toBe(before);
  });

  it("has the real app's rules: day, place, limit, unknown ids", () => {
    const s = createSeed(today);
    expect(d.createPlanItem(s, "tokyo", input({ day: "2028-03-09" }), stamp("n"))).toBe("plan.noSuchDay");
    expect(d.createPlanItem(s, "tokyo", input({ placeId: "p-fushimi" }), stamp("n"))).toBe("plan.noSuchPlace");
    expect(d.createPlanItem(s, "ghost", input(), stamp("n"))).toBe("errors.notFound");
    expect(d.updatePlanItem(s, "ghost", input(), NOW)).toBe("errors.notFound");
    const full = { ...s, plan: Array.from({ length: MAX_PLAN_ITEMS }, (_, i) => ({ ...s.plan[0], id: `x${i}` })) };
    expect(d.createPlanItem(full, "tokyo", input(), stamp("n"))).toBe("plan.full");
  });

  it("keeps lines when the dates change or a place goes, and drops them with the trip", () => {
    const s = createSeed(today);
    const { startDate, endDate } = d.getTrip(s, "tokyo")!;
    const aMonthLater = { ...trip(), startDate: new Date(addDays(startDate!, 30)), endDate: new Date(addDays(endDate!, 30)) };
    const moved = d.updateTrip(s, "tokyo", aMonthLater)!; // the whole trip: its plan moves with it
    expect(arranged(moved).outside).toEqual([]);
    expect(arranged(moved).days[0].items.map((x) => x.id)).toEqual(arranged(s).days[0].items.map((x) => x.id));
    const planned = arranged(moved).days.flatMap((x) => x.items).length;

    const changed = d.updateTrip(moved, "tokyo", { ...trip(), startDate: null, endDate: null })!;
    expect(arranged(changed).outside).toHaveLength(planned);
    const { id, day } = arranged(changed).outside[0];
    expect(d.updatePlanItem(changed, id, input({ day }), NOW)).toBeTypeOf("object"); // it may keep its old day
    expect(d.listPlan(d.deletePlace(s, "p-asakusa").state, "tokyo").find((x) => x.id === "plan-4")).toMatchObject({ place: null });
    expect(bin.deleteTrip(s, "tokyo", stamp("x"))!.plan).toEqual([]);
  });
});

describe("the wish list", () => {
  const s = createSeed("2028-02-10");
  const input: d.PlaceInput = { name: "Uji", address: null, note: null, latitude: null, longitude: null };
  const ids = (state: d.DemoState) => d.listWishes(state).map((w) => w.id);

  it("has samples: what both want on top, then the newest", () => {
    expect(ids(s)).toEqual(["wish-teshima", "wish-kinosaki", "wish-golden-gai", "wish-ine"]);
    expect(d.getWish(s, "wish-ine")).toMatchObject({ addedBy: { id: "sam", name: "Sam" }, hearts: [{ id: "sam", name: "Sam" }] });
    expect(d.getWish(s, "nope")).toBeNull();
  });

  it("adds, changes, likes and deletes one, and leaves the others alone", () => {
    const added = d.createWish(s, input, stamp("new")) as d.DemoState;
    expect(d.getWish(added, "new")).toMatchObject({ ...input, addedBy: { id: "alex" }, hearts: [{ id: "alex" }] });
    const changed = d.updateWish(added, "new", { ...input, note: "tea" }) as d.DemoState;
    const without = d.setWishHeart(d.setWishHeart(changed, "new", false) as d.DemoState, "new", false) as d.DemoState;
    expect(d.getWish(without, "new")).toMatchObject({ note: "tea", hearts: [] });
    expect(ids(d.setWishHeart(s, "wish-ine", true) as d.DemoState)[1]).toBe("wish-teshima"); // Ine is the newest of three now
    expect(d.deleteWish(without, "new")).toEqual(s);
  });

  it("takes one into a trip: it is a place there, and no longer on the list", () => {
    const next = d.takeWish(s, "wish-teshima", "tokyo", NOW) as d.DemoState;
    expect(d.getTrip(next, "tokyo")!.places.at(-1)).toMatchObject({ id: "wish-teshima", tripId: "tokyo", address: "Karato, Teshima, Kagawa", longitude: 134.0915 });
    expect(next.places.at(-1)).not.toHaveProperty("hearts");
    expect(ids(next)).toEqual(ids(s).slice(1));
    expect([d.takeWish(next, "wish-teshima", "tokyo", NOW), d.takeWish(s, "wish-ine", "ghost", NOW)]).toEqual(["wishes.gone", "wishes.noTrip"]);
  });

  it("a line of the plan can name one, unless its day is wrong", () => {
    const line: PlanItemInput = { title: "Art", note: null, day: null, startsAt: null, placeId: "wish-teshima" };
    const added = d.createPlanItem(s, "tokyo", line, stamp("new")) as d.DemoState;
    expect(d.listPlan(added, "tokyo").at(-1)).toMatchObject({ id: "new", place: { id: "wish-teshima", tripId: "tokyo" } });
    const changed = d.updatePlanItem(added, "new", { ...line, placeId: "wish-ine" }, NOW) as d.DemoState;
    expect([ids(changed), d.getTrip(changed, "tokyo")!.placeCount]).toEqual([["wish-kinosaki", "wish-golden-gai"], 4]);
    expect(d.createPlanItem(s, "tokyo", { ...line, day: "2030-01-01" }, stamp("new"))).toBe("plan.noSuchDay");
  });

  it("has the real app's rules: 300 of them, and it says when one is gone", () => {
    const many = { ...s, wishes: Array.from({ length: 300 }, (_, i) => ({ ...s.wishes[0], id: `w${i}` })) };
    expect(d.createWish(many, input, stamp("new"))).toBe("wishes.full");
    expect([d.updateWish(s, "nope", input), d.setWishHeart(s, "nope", true), d.takeWish(s, "nope", "tokyo", NOW)]).toEqual(Array(3).fill("wishes.gone"));
  });
});

describe("the packing list and the budget", () => {
  const s = createSeed();
  const pack = (state: d.DemoState, names: string[], carrierId: string | null = null, tripId = "kyoto") =>
    d.addPackingItems(state, { tripId, names, carrierId }, stamp("new"));
  const money = { name: "Hotel", category: "stay", currency: "JPY", planned: 100, spent: null, paidById: null, paidForId: null } as const;
  const back = { fromId: "sam", currency: "JPY", amount: 20 } as const;

  it("adds, changes and deletes one line and leaves the others alone", () => {
    const added = pack(s, ["a", "b"], "sam") as d.DemoState;
    expect(d.getPackingList(added, "kyoto")!.items.map((item) => [item.id, item.name, item.carrierId])).toEqual([["new-0", "a", "sam"], ["new-1", "b", "sam"]]);
    const ticked = d.updatePackingItem(added, "new-0", { packed: true }) as d.DemoState;
    expect(ticked.packing.filter((item) => item.tripId === "kyoto")).toMatchObject([{ name: "a", carrierId: "sam", packed: true }, { packed: false }]);
    expect(d.deletePackingItem(ticked, "new-0").packing).toHaveLength(s.packing.length + 1);

    const planned = d.addBudgetItem(s, "kyoto", money, stamp("m")) as d.DemoState;
    const spent = d.updateBudgetItem(planned, "m", { ...money, spent: 90 }) as d.DemoState;
    expect(d.getBudget(spent, "kyoto")!.items).toMatchObject([{ id: "m", planned: 100, spent: 90 }]);
    expect(d.deleteBudgetItem(spent, "m").budget).toEqual(s.budget);
  });

  it("knows who paid, and money that was given back", () => {
    const paid = d.addBudgetItem(s, "kyoto", { ...money, spent: 90, paidById: "alex" }, stamp("m")) as d.DemoState;
    const returned = d.addPayback(paid, "kyoto", back, stamp("b")) as d.DemoState;
    const owed = (state: d.DemoState) => owedIn(d.getBudget(state, "kyoto")!)?.open.map(({ from, to, amount }) => [from.name, to.name, amount]);
    expect([owed(s), owed(paid), owed(returned), owed(d.deletePayback(returned, "b"))]).toEqual([undefined, [["Sam", "Alex", 45]], [["Sam", "Alex", 25]], [["Sam", "Alex", 45]]]);
    // The sample trip shows all of it: yen one way, baht the other, and one sum with the rate.
    const sample = owedIn(d.getBudget(s, "tokyo")!)!;
    expect(sample.open.map(({ from, amount, currency }) => [from.name, amount, currency])).toEqual([["Sam", 3_588_25, "THB"]]);
    expect(sample.madeOf.map(({ from, amount, currency }) => [from.name, amount, currency])).toEqual([["Alex", 28_800, "JPY"], ["Sam", 9_780_25, "THB"]]);
  });

  it("has the real app's rules: 200 lines, people of the book, a first list only for an empty one", () => {
    const names = Array.from({ length: 200 }, (_, i) => `n${i}`);
    const full = pack(s, names) as d.DemoState;
    expect(pack(full, ["one more"])).toBe("full");
    expect(pack(s, [...names, "one more"])).toBe("full");
    expect([pack(s, ["a"], "stranger"), d.updatePackingItem(s, "pack-1", { carrierId: "stranger" })]).toEqual(["noPerson", "noPerson"]);
    expect(d.addStarterList(s, "tokyo", ["a"], stamp("new"))).toBe(s);
    expect((d.addStarterList(s, "kyoto", ["a"], stamp("new")) as d.DemoState).packing).toHaveLength(s.packing.length + 1);

    const line = d.addBudgetItem(s, "kyoto", money, stamp("m")) as d.DemoState;
    const many = { ...s, budget: Array.from({ length: 200 }, (_, i) => ({ ...line.budget.at(-1)!, id: `m${i}` })) };
    expect(d.addBudgetItem(many, "kyoto", money, stamp("m"))).toBe("full");
    const named = { ...money, paidForId: "stranger" };
    expect([d.addBudgetItem(s, "kyoto", named, stamp("m")), d.updateBudgetItem(s, "money-1", named)]).toEqual(["noPerson", "noPerson"]);
    expect(d.addPayback(s, "kyoto", { ...back, fromId: "stranger" }, stamp("b"))).toBe("noPerson");
    const paidOften = { ...s, paybacks: Array.from({ length: 100 }, (_, i) => ({ ...back, id: `b${i}`, tripId: "kyoto", createdAt: "" })) };
    expect(d.addPayback(paidOften, "kyoto", back, stamp("b"))).toBe("paybacksFull");
  });

  it("says when the trip or the line is not there", () => {
    expect([d.getPackingList(s, "nope"), d.getBudget(s, "nope")]).toEqual([null, null]);
    expect([pack(s, ["a"], null, "nope"), d.addStarterList(s, "nope", ["a"], stamp("x")), d.updatePackingItem(s, "nope", { packed: true })]).toEqual(Array(3).fill("notFound"));
    expect([d.addBudgetItem(s, "nope", money, stamp("x")), d.updateBudgetItem(s, "nope", money), d.setRate(s, "nope", 1), d.addPayback(s, "nope", back, stamp("x"))]).toEqual(Array(4).fill("notFound"));
  });

  it("keeps the rate with the trip, and deletes both lists with it", () => {
    const next = d.setRate(s, "tokyo", 2300) as d.DemoState;
    expect(d.getBudget(next, "tokyo")!.satangPer100Yen).toBe(2300);
    expect(d.getBudget(d.setRate(next, "tokyo", null) as d.DemoState, "tokyo")!.satangPer100Yen).toBeNull();
    const without = bin.deleteTrip(s, "tokyo", stamp("x"))!;
    expect([without.packing, without.budget, without.paybacks]).toEqual([[], [], []]);
  });
});

describe("two sides of a memory", () => {
  const sidesOf = (s: d.DemoState, id: string) => d.getMemory(s, id)!.sides.map(({ name, heart, content }) => [name, heart, content]);

  it("lets one add to what the other wrote, change it and take it away", () => {
    let s = d.changeSide(createSeed(), "mem-kyoto-1", { heart: true })!;
    s = d.changeSide(s, "mem-kyoto-1", { content: "So steep!" })!;
    expect(sidesOf(s, "mem-kyoto-1")).toEqual([["Alex", true, "So steep!"]]);
    expect(d.getMemory(s, "mem-kyoto-1")!.author).toEqual({ id: "sam", name: "Sam" });
    s = d.changeSide(d.changeSide(s, "mem-kyoto-1", { heart: false })!, "mem-kyoto-1", { content: null })!;
    expect(sidesOf(s, "mem-kyoto-1")).toEqual([]);
  });

  it("has no side for the one who wrote it, and search finds the other's words", () => {
    expect(d.changeSide(createSeed(), "mem-kyoto-2", { heart: true })).toBeNull();
    expect(d.changeSide(createSeed(), "gone", { heart: true })).toBeNull();
    const { memories } = d.search(createSeed(), readSearch({ q: "กลั้นหัวเราะ" }));
    expect(memories.items.map((m) => [m.id, m.sides[0].content?.includes("กลั้นหัวเราะ")])).toEqual([["mem-kyoto-2", true]]);
  });
});

describe("the day of a photo", () => {
  const added = (s: d.DemoState, id: string, memoryId: string | null, takenAt: string | null) =>
    d.addMedia(s, { id, tripId: "kyoto", memoryId, width: 4, height: 3, takenAt, lovedBy: [], createdAt: "2026-06-01T10:00:00.000Z", thumbUrl: "data:image/jpeg;base64,AA==", fullUrl: "data:image/jpeg;base64,AA==" })!;
  const taken = (s: d.DemoState, id: string) => s.media.find((m) => m.id === id)?.takenAt;

  it("comes from the photo, or else from its memory", () => {
    expect(taken(added(createSeed(), "x", "mem-kyoto-1", null), "x")).toBe("2026-03-29T00:00:00.000Z");
    expect(taken(added(createSeed(), "x", "mem-kyoto-1", "2026-03-30T09:00:00.000Z"), "x")).toBe("2026-03-30T09:00:00.000Z");
    expect(taken(added(createSeed(), "x", null, null), "x")).toBeNull();
  });

  it("can be chosen for several photos, and keeps the time of the day", () => {
    const s = added(added(createSeed(), "x", null, null), "y", null, "2026-03-30T09:15:00.000Z");
    const next = d.setPhotoDay(s, ["x", "y"], new Date("2026-04-01T00:00:00Z"))!;
    expect([taken(next, "x"), taken(next, "y")]).toEqual(["2026-04-01T00:00:00.000Z", "2026-04-01T09:15:00.000Z"]);
    expect(taken(d.setPhotoDay(next, ["y"], null)!, "y")).toBeNull();
    expect(d.setPhotoDay(s, ["gone"], null)).toBeNull();
  });

  it("puts photos in order: newest day first on the trip page, those without a day before them", () => {
    const s = added(added(createSeed(), "x", null, null), "y", null, "2027-01-01T09:15:00.000Z");
    expect(d.getTrip(s, "kyoto")!.media.slice(0, 2).map((m) => m.id)).toEqual(["x", "y"]);
  });
});

describe("hearts on photos", () => {
  const s = createSeed();
  const names = (state: d.DemoState, id: string) => d.getMedia(state, id)!.hearts.map((person) => person.name);

  it("are given and taken for oneself, on many photos at once", () => {
    expect([names(s, "m-kyoto-2"), names(s, "m-kyoto-3")]).toEqual([[], ["Sam"]]);
    const on = d.setPhotoHearts(s, ["m-kyoto-2", "m-kyoto-3", "gone"], true)!;
    expect([names(on, "m-kyoto-2"), names(on, "m-kyoto-3"), names(on, "m-osaka-2")]).toEqual([["Alex"], ["Alex", "Sam"], []]);
    expect(d.setPhotoHearts(on, ["m-kyoto-3"], true)).toEqual(on); // the same tap twice
    expect(names(d.setPhotoHearts(on, ["m-kyoto-2", "m-kyoto-3"], false)!, "m-kyoto-3")).toEqual(["Sam"]);
    expect(d.setPhotoHearts(s, ["gone"], true)).toBeNull();
  });

  it("choose what the gallery, the page for tidying and the book show", () => {
    const some = (hearts?: Hearts, tripId?: string) => d.listMedia(s, tripId, hearts).map((m) => m.id);
    const [mine, sams, both] = [some("mine"), d.listMedia(s, undefined, "any").filter((m) => m.hearts.some((p) => p.id === "sam")).map((m) => m.id), some("both")];
    expect(both).toEqual(mine.filter((id) => sams.includes(id)));
    expect(new Set([...mine, ...sams])).toEqual(new Set(some("any")));
    expect([some("any").length, both.length, mine.length].every((n) => n > 0 && n < s.media.length)).toBe(true);
    expect(some("both", "kyoto")).toEqual(["m-kyoto-6", "m-kyoto-1"]);
    expect(d.getTidy(s, "kyoto").photos.filter((m) => m.loved).map((m) => m.id)).toEqual(some("mine", "kyoto"));
    const inBook = (hearts?: Hearts) => d.getTripBook(d.setCover(s, "kyoto", "m-kyoto-2")!, "kyoto", hearts)!;
    expect([inBook().photoCount, inBook("any").photoCount, inBook("both").photoCount]).toEqual([5, 4, 2]);
    expect(inBook("both").cover!.photos[0].id).toBe("m-kyoto-2");
  });

  it("come back with their photo from the bin", () => {
    const without = bin.deleteTrip(s, "kyoto", stamp("x"))!;
    expect(d.getMedia(without, "m-kyoto-1")).toBeNull();
    expect(names(bin.bringBack(without, "x", NOW) as d.DemoState, "m-kyoto-1")).toEqual(["Alex", "Sam"]);
  });
});

describe("tidying photos", () => {
  const input: d.MemoryInput = { title: "New", content: "x", happenedAt: new Date("2026-04-02T08:30:00Z"), mood: null, tags: [] };
  const photo = (id: string, tripId = "kyoto"): d.MediaRec => ({ ...createSeed().media[0], id, tripId, memoryId: null, takenAt: null });
  const s = [photo("x"), photo("y"), photo("z", "tokyo")].reduce((state, m) => d.addMedia(state, m)!, createSeed());
  const of = (state: d.DemoState, id: string) => state.media.find((m) => m.id === id);

  it("shows what is still to do", () => {
    const { photos, counts, memories } = d.getTidy(s, "kyoto");
    expect(photos.slice(0, 2).map((m) => m.id)).toEqual(["y", "x"]); // without a date first, as in the gallery
    expect(counts).toEqual({ all: photos.length, loose: photos.filter((m) => !m.memoryId).length, undated: 2 });
    expect(d.getTidy(s, "kyoto", "undated").photos.map((m) => m.id)).toEqual(["y", "x"]);
    expect(d.getTidy(s, "kyoto", "loose").photos.every((m) => m.memoryId === null)).toBe(true);
    expect(memories.map((m) => m.id)).toEqual(d.getTrip(s, "kyoto")!.memories.map((m) => m.id));
  });

  it("puts photos into a memory of the same trip, which gives them its day, and takes them out", () => {
    const memory = s.memories.find((m) => m.tripId === "kyoto")!;
    const inside = d.putIntoMemory(s, "kyoto", ["x", "z"], memory.id)!;
    expect(of(inside, "x")).toMatchObject({ memoryId: memory.id, takenAt: `${memory.happenedAt.slice(0, 10)}T00:00:00.000Z` });
    expect(of(inside, "z")).toEqual(of(s, "z")); // a photo of another trip
    expect(of(d.putIntoMemory(inside, "kyoto", ["x"], null)!, "x")).toMatchObject({ memoryId: null, takenAt: of(inside, "x")!.takenAt });
    for (const [trip, id, target] of [["kyoto", "z", memory.id], ["tokyo", "z", memory.id], ["kyoto", "x", "gone"], ["kyoto", "gone", null]] as const) {
      expect(d.putIntoMemory(s, trip, [id], target)).toBeNull();
    }
  });

  it("writes a memory with them, or nothing at all", () => {
    const next = d.writeMemoryWith(s, "kyoto", ["x", "y"], input, stamp("new"))!;
    expect(d.getMemory(next, "new")!.media.map((m) => m.id).sort()).toEqual(["x", "y"]);
    expect(d.writeMemoryWith(s, "kyoto", ["gone"], input, stamp("new"))).toBeNull();
  });

  it("deletes them, with a cover that is among them", () => {
    const next = bin.deletePhotos(d.setCover(s, "kyoto", "x")!, "kyoto", ["x", "y", "z"], stamp("new"))!;
    expect([of(next, "x"), of(next, "y"), of(next, "z")?.id]).toEqual([undefined, undefined, "z"]);
    expect(next.trips.find((t) => t.id === "kyoto")!.coverMediaId).toBeNull();
    expect(bin.deletePhotos(s, "kyoto", ["z"], stamp("new"))).toBeNull();
  });
});

describe("the year", () => {
  const TODAY = "2026-12-28"; // the night in Gion was on 28 December 2025, and Tokyo is still to come
  const s = createSeed(TODAY);
  const photosIn = (hearts?: Hearts) =>
    d.getYearBook(s, 2026, TODAY, hearts).trips.flatMap((t) => t.days.flatMap((day) => [...day.memories.flatMap((m) => m.rows), ...day.photos].flatMap((row) => row.photos.map(({ id }) => id))));

  it("counts the samples like the real app", () => {
    expect(d.listYears(s, TODAY)).toEqual([2026, 2025]);
    const year = d.getYear(s, 2026, TODAY);
    expect(year).toMatchObject({ until: TODAY, counts: { trips: 1, daysAway: 7, memories: 3, photos: 5 }, spans: [{ tripId: "kyoto", first: "2026-03-28", last: "2026-04-03" }], noDates: [], undated: [] });
    expect(year.months.map(({ month, daysAway, stops }) => [month, daysAway, stops.map(({ memories, photos }) => [memories.total, photos.total])])).toEqual([["2026-03", 4, [[2, 4]]], ["2026-04", 3, [[1, 1]]]]);
    // Of four photos three are shown: those with a heart.
    expect(year.months[0].stops[0].photos.items.map((m) => [m.id, m.hearts.length])).toEqual([["m-kyoto-1", 2], ["m-kyoto-3", 1], ["m-kyoto-4", 1]]);
    expect(d.getYear(s, 2025, TODAY)).toMatchObject({ until: null, counts: { trips: 3, daysAway: 6, memories: 4, photos: 3 }, undated: [{ id: "osaka", photos: 1 }] });
  });

  it("makes a book of it, also with only the photos that have hearts", () => {
    const book = d.getYearBook(s, 2026, TODAY);
    expect(book).toMatchObject({ year: 2026, people: ["Alex", "Sam"], photoCount: 5, missing: { memories: 0, photos: 0 }, trips: [{ id: "kyoto", cover: null }] });
    expect(book.trips[0].days.map(({ number, memories }) => [number, memories.map((m) => m.id)])).toEqual([[2, ["mem-kyoto-1"]], [4, ["mem-kyoto-2"]], [5, ["mem-kyoto-3"]]]);
    expect(photosIn()).toEqual(["m-kyoto-1", "m-kyoto-2", "m-kyoto-3", "m-kyoto-4", "m-kyoto-6"]);
    expect(photosIn("both")).toEqual(["m-kyoto-1", "m-kyoto-6"]);
  });

  it("leads to it from the home page around New Year, and not with a trip that lies in the bin", () => {
    const lookBack = (state: d.DemoState, today: string) => d.dashboard(state, today).lookBack;
    expect(lookBack(s, TODAY)).toEqual({ year: 2026, spans: [{ tripId: "kyoto", first: "2026-03-28", last: "2026-04-03" }] });
    expect(lookBack(s, "2026-12-25")).toBeNull();
    const without = bin.deleteTrip(s, "kyoto", stamp("bin"))!;
    expect([lookBack(without, TODAY), d.getYear(without, 2026, TODAY).months, d.listYears(without, TODAY)]).toEqual([null, [], [2025]]);
  });
});

describe("bookings", () => {
  const s = createSeed("2028-02-10"); // Tokyo: 4 to 8 March
  const input: BookingInput = { kind: "train", title: "To Nikko", day: "2028-03-07", startsAt: 540, endDay: null, endsAt: 681, number: null, address: null, note: null };
  const ids = (state: d.DemoState) => d.listBookings(state, "tokyo").map((b) => b.id);

  it("has samples that all stand on a day of the trip, in the order in which they happen", () => {
    expect(ids(s)).toEqual(["book-1", "book-2", "book-3", "book-4"]);
    const { days, outside } = arrangePlan(d.getTrip(s, "tokyo")!, stopsOf(d.listBookings(s, "tokyo")), "2028-02-10");
    expect([days.map((day) => day.items.length), outside]).toEqual([[2, 0, 1, 0, 2], []]);
  });

  it("adds, changes and deletes one without changing the state it was given", () => {
    const before = JSON.stringify(s);
    const added = d.createBooking(s, "tokyo", input, stamp("new")) as d.DemoState;
    expect(ids(added)).toEqual(["book-1", "book-2", "book-3", "new", "book-4"]);
    const changed = d.updateBooking(added, "new", { ...input, day: "2028-03-04", title: "To Yokohama" })!;
    expect(d.listBookings(changed.state, changed.tripId)[1]).toMatchObject({ id: "new", title: "To Yokohama", tickets: [] });
    const gone = bin.deleteBooking(changed.state, "new", stamp("x"))!;
    expect([ids(gone.state), gone.tripId]).toEqual([ids(s), "tokyo"]);
    expect(JSON.stringify(s)).toBe(before);
  });

  it("has the real app's rules: limit, unknown ids, and they keep their day when the trip moves", () => {
    expect(d.createBooking(s, "ghost", input, stamp("n"))).toBe("errors.notFound");
    expect([d.updateBooking(s, "ghost", input), bin.deleteBooking(s, "ghost", stamp("n"))]).toEqual([null, null]);
    const full = { ...s, bookings: Array.from({ length: MAX_BOOKINGS }, (_, i) => ({ ...s.bookings[0], id: `x${i}` })) };
    expect(d.createBooking(full, "tokyo", input, stamp("n"))).toBe("bookings.full");
    expect(typeof d.createBooking(full, "kyoto", input, stamp("n"))).toBe("object");
    const moved = d.updateTrip(s, "tokyo", { ...trip(), startDate: new Date("2028-04-04"), endDate: new Date("2028-04-08") })!;
    expect(d.listBookings(moved, "tokyo")).toEqual(d.listBookings(s, "tokyo"));
  });
});

describe("the bin", () => {
  const s = createSeed();
  const later = (days: number, ms = 0) => new Date(Date.parse(NOW) + days * 24 * 60 * 60_000 + ms).toISOString();
  /** Everything in the book, whatever its order in the lists. */
  const book = ({ bin: inBin, version, ...lists }: d.DemoState) =>
    [inBin.length, version, Object.fromEntries(Object.entries(lists).map(([name, rows]) => [name, [...rows].sort((a, b) => (a.id < b.id ? -1 : 1))]))];
  const back = (state: d.DemoState, id: string, now = NOW) => {
    const next = bin.bringBack(state, id, now);
    if (typeof next === "string") throw new Error(next);
    return next;
  };
  const kyotoPhotos = ["m-kyoto-1", "m-kyoto-2"]; // the first one is the cover, and in a memory

  it("gives back a trip, a memory, a booking and photos just as they were", () => {
    expect(s.trips.find((t) => t.id === "kyoto")!.coverMediaId).toBe(kyotoPhotos[0]);
    for (const gone of [
      bin.deleteTrip(s, "tokyo", stamp("x")), // with a plan, bookings, a packing list, a budget and money given back
      bin.deleteTrip(s, "kyoto", stamp("x")),
      bin.deleteMemory(s, "mem-kyoto-1", stamp("x"))!.state,
      bin.deleteBooking(s, "book-2", stamp("x"))!.state,
      bin.deletePhotos(s, "kyoto", kyotoPhotos, stamp("x")),
      bin.deleteMedia(s, kyotoPhotos[0], stamp("x")),
    ]) {
      expect(book(gone!)).not.toEqual(book(s));
      expect(book(back(d.parseState(JSON.parse(JSON.stringify(gone)))!, "x"))).toEqual(book(s));
    }
  });

  it("says what is in it, the last deletion first", () => {
    const memory = bin.deleteMemory(s, "mem-kyoto-1", stamp("memory"))!.state;
    const photos = bin.deletePhotos(memory, "kyoto", kyotoPhotos, { id: "photos", now: later(1) })!;
    const all = bin.deleteTrip(photos, "kyoto", { id: "trip", now: later(2) })!;
    const title = s.trips.find((t) => t.id === "kyoto")!.title;
    const [trip, two, one] = bin.listBin(all, later(2));
    expect(trip).toMatchObject({ id: "trip", kind: "trip", tripTitle: title, needsTrip: false, memory: null, booking: null, daysLeft: 30 });
    expect([trip.memories, trip.photos]).toEqual([all.bin[0].held.memories.length, all.bin[0].held.media.length]);
    expect(two).toMatchObject({ kind: "photos", tripTitle: title, needsTrip: true, photos: 2, daysLeft: 29 });
    expect(two.some.map((photo) => photo.id).sort()).toEqual(kyotoPhotos);
    expect(one).toMatchObject({ kind: "memory", needsTrip: true, memory: { id: "mem-kyoto-1" }, photos: 0, memories: 0, daysLeft: 28 });
    expect(bin.getBinEntry(all, "memory", later(2))).toEqual(one);
    expect(bin.getBinEntry(all, "nope", later(2))).toBeNull();
    const booking = bin.deleteBooking(s, "book-2", stamp("booking"))!.state;
    expect(bin.listBin(booking, NOW)).toMatchObject([{ kind: "booking", needsTrip: false, memory: null, booking: { id: "book-2", title: "โรงแรมเล็กในอาซากุสะ" }, photos: 0 }]);
  });

  it("gives back a memory and its photos in any order, but both after their trip", () => {
    const withoutPhoto = bin.deleteMedia(s, kyotoPhotos[0], stamp("photo"))!;
    const neither = bin.deleteMemory(withoutPhoto, "mem-kyoto-1", stamp("memory"))!.state;
    const nothing = bin.deleteTrip(neither, "kyoto", stamp("trip"))!;
    expect([bin.bringBack(nothing, "photo", NOW), bin.bringBack(nothing, "memory", NOW), bin.bringBack(nothing, "nope", NOW)]).toEqual(["tripFirst", "tripFirst", "notFound"]);
    expect(back(back(nothing, "trip"), "photo").media.find((m) => m.id === kyotoPhotos[0])!.memoryId).toBeNull();
    expect(book(back(back(back(nothing, "trip"), "photo"), "memory"))).toEqual(book(s));
    expect(book(back(back(back(nothing, "trip"), "memory"), "photo"))).toEqual(book(s));
  });

  it("keeps a cover that was chosen meanwhile", () => {
    const gone = bin.deleteMedia(s, kyotoPhotos[0], stamp("x"))!;
    expect(back(d.setCover(gone, "kyoto", kyotoPhotos[1])!, "x").trips.find((t) => t.id === "kyoto")!.coverMediaId).toBe(kyotoPhotos[1]);
  });

  it("forgets everything after 30 days, or as soon as somebody says so", () => {
    const first = bin.deleteMedia(s, kyotoPhotos[0], stamp("first"))!;
    expect(bin.listBin(first, later(30, -1)).map((entry) => entry.daysLeft)).toEqual([1]);
    expect(bin.listBin(first, later(30))).toEqual([]);
    expect(bin.bringBack(first, "first", later(30))).toBe("notFound");
    expect(bin.deleteMedia(first, kyotoPhotos[1], { id: "second", now: later(30) })!.bin.map((entry) => entry.id)).toEqual(["second"]);

    const second = bin.deleteTrip(first, "kyoto", { id: "second", now: later(1) })!;
    const third = bin.deleteTrip(second, "osaka", { id: "third", now: later(2) })!;
    const ids = (state: d.DemoState | null) => state?.bin.map((entry) => entry.id);
    expect([ids(bin.deleteForGood(third, "first")), ids(bin.deleteForGood(third, "second")), ids(bin.deleteForGood(third, "nope"))]).toEqual([["third", "second"], ["third"], undefined]);
    expect([ids(bin.emptyBin(third, new Date(later(1)))), ids(bin.emptyBin(third, new Date(later(2))))]).toEqual([["third"], []]);
  });

  it("has nothing to say about what is not there", () => {
    expect([bin.deleteTrip(s, "nope", stamp("x")), bin.deleteMemory(s, "nope", stamp("x")), bin.deleteMedia(s, "nope", stamp("x"))]).toEqual([null, null, null]);
  });
});

describe("loading saved data", () => {
  it("rejects anything that is not valid saved data", () => {
    expect(d.parseState(null)).toBeNull();
    expect(d.parseState("x")).toBeNull();
    expect(d.parseState({})).toBeNull();
    expect(d.parseState({ ...createSeed(), version: d.STATE_VERSION + 1 })).toBeNull();
    expect(d.parseState({ ...createSeed(), version: 1 })).toBeNull(); // old generated-art data starts again
    expect(d.parseState({ ...createSeed(), trips: "nope" })).toBeNull();
    for (const wishes of [undefined, "nope", [null], [{ id: "w", name: "x" }]]) expect(d.parseState({ ...createSeed(), wishes })).toBeNull();
    expect(d.parseState({ ...createSeed(), media: [{ ...createSeed().media[0], lovedBy: undefined }] })).toBeNull();
  });

  it("looks at what is in the bin just as closely", () => {
    const [entry] = bin.deleteMemory(createSeed(), "mem-kyoto-1", stamp("x"))!.state.bin;
    const load = (...inBin: unknown[]) => d.parseState({ ...createSeed(), bin: inBin });
    expect(load(entry)?.bin).toEqual([entry]);
    const evil = { ...entry.held, media: [{ ...createSeed().media[0], thumbUrl: "javascript:alert(1)" }] };
    for (const bad of [null, {}, { ...entry, kind: "x" }, { ...entry, kind: "trip" }, { ...entry, kind: "booking" }, { ...entry, kind: undefined }, { ...entry, deletedAt: "x" }, { ...entry, photoIds: null }, { ...entry, held: {} }, { ...entry, held: evil }]) {
      expect(load(bad)).toBeNull();
    }
    expect(d.parseState({ ...createSeed(), bin: undefined })).toBeNull();
  });

  it("keeps what was written before there were a bin, bookings and hearts on photos, without any", () => {
    const { bin: inBin, bookings, media, ...rest } = createSeed();
    expect([inBin.length, bookings.length > 0]).toEqual([0, true]);
    const old = media.map(({ lovedBy, ...m }) => (lovedBy.length > 9 ? { ...m, lovedBy } : m));
    expect(old.some((m) => "lovedBy" in m)).toBe(false);
    const now = d.parseState(JSON.parse(JSON.stringify({ ...rest, media: old, version: 5 })));
    expect(now).toEqual({ ...rest, media: media.map((m) => ({ ...m, lovedBy: [] })), version: d.STATE_VERSION, bin: [], bookings: [] });
    expect(d.parseState({ ...rest, version: 5 })).toBeNull();
  });

  it("keeps what was written before there was a planner, with an empty one", () => {
    const { plan, packing, budget, paybacks, ...rest } = createSeed();
    expect([plan.length, packing.length, budget.length, paybacks.length].every((n) => n > 0)).toBe(true);
    const trips = rest.trips.map(({ satangPer100Yen, ...trip }) => (satangPer100Yen === undefined ? trip : { ...trip, title: "Mine" }));
    const old = d.parseState(JSON.parse(JSON.stringify({ ...rest, trips, version: 2 })));
    expect(old).toMatchObject({ version: d.STATE_VERSION, plan: [], packing: [], budget: [], paybacks: [], memories: rest.memories.map((m) => ({ ...m, authorId: null, sides: [] })) });
    expect(old!.trips[0]).toMatchObject({ title: "Mine", satangPer100Yen: null });
    expect(d.parseState({ version: 2 })).toBeNull();
  });

  it("keeps a budget from before it knew who paid: then both did. There was no wish list either", () => {
    const { paybacks, wishes, ...rest } = createSeed();
    expect([paybacks.length, wishes.length].every((n) => n > 0)).toBe(true);
    const budget = rest.budget.map(({ paidById, paidForId, ...line }) => (paidById === undefined && paidForId === undefined ? line : { ...line }));
    expect(budget[0]).not.toHaveProperty("paidById");
    const now = d.parseState(JSON.parse(JSON.stringify({ ...rest, budget, version: 4 })))!;
    expect(now).toMatchObject({ version: d.STATE_VERSION, paybacks: [], wishes: [], trips: rest.trips });
    expect(now.budget).toEqual(budget.map((line) => ({ ...line, paidById: null, paidForId: null })));
    expect(owedIn(d.getBudget(now, "tokyo")!)).toBeNull();
  });

  it("keeps photos from before they had a date: those of a memory get its day, the others stay without one", () => {
    const { media, ...rest } = createSeed();
    const old = { ...rest, version: 3, media: media.map(({ takenAt, ...m }) => (takenAt === undefined ? m : { ...m })) };
    const now = d.parseState(JSON.parse(JSON.stringify(old)))!;
    expect(now.media).toHaveLength(media.length);
    for (const m of now.media) {
      const memory = rest.memories.find((x) => x.id === m.memoryId);
      expect(m.takenAt).toBe(memory ? `${memory.happenedAt.slice(0, 10)}T00:00:00.000Z` : null);
    }
    expect(d.parseState({ version: 3 })).toBeNull();
  });

  it("keeps memories from before they had an author and a second side", () => {
    const { memories, ...rest } = createSeed();
    const before = memories.map(({ authorId, sides, ...m }) => (authorId === undefined && !sides ? null : m));
    const now = d.parseState(JSON.parse(JSON.stringify({ ...rest, version: 3, memories: before })))!;
    expect(now.memories).toEqual(before.map((m) => ({ ...m, authorId: null, sides: [] })));
  });

  it("rejects picture addresses that are not uploads or the bundled photos", () => {
    const withUrl = (url: string) => {
      const seed = createSeed();
      return { ...seed, media: seed.media.map((m, i) => (i === 0 ? { ...m, thumbUrl: url, fullUrl: url } : m)) };
    };
    for (const bad of ["https://evil.example/x.jpg", "//evil.example/photos/x.jpg", "/photos/../secret.jpg", "/a.b/photos/x.jpg", "javascript:alert(1)"]) {
      expect(d.parseState(withUrl(bad))).toBeNull();
    }
    expect(d.parseState(withUrl("/Project-Web-Japan/photos/m-kyoto-1.jpg"))).not.toBeNull();
  });

  it("rejects photos whose source is not an image data URL", () => {
    const s = createSeed();
    const bad = { ...s, media: [{ ...s.media[0], thumbUrl: "https://example.com/x.png" }] };
    expect(d.parseState(bad)).toBeNull();
    const js = { ...s, media: [{ ...s.media[0], fullUrl: "javascript:alert(1)" }] };
    expect(d.parseState(js)).toBeNull();
  });
});

describe("validation is the real app's", () => {
  it("uses the real trip schema (required title, end not before start)", () => {
    const form = (v: Record<string, string>) => {
      const f = new FormData();
      for (const [k, val] of Object.entries(v)) f.set(k, val);
      return parseForm(createTripSchema, f);
    };
    expect(form({ title: "  " }).ok).toBe(false);
    expect(form({ title: "ok", startDate: "2030-02-02", endDate: "2030-02-01" }).ok).toBe(false);
    expect(form({ title: "ok", startDate: "2030-02-01", endDate: "2030-02-02" }).ok).toBe(true);
  });
});

describe("router helpers", () => {
  it("parses the hash into a path and query", () => {
    expect(parseHash("")).toMatchObject({ path: "/" });
    expect(parseHash("#/trips/abc/")).toMatchObject({ path: "/trips/abc" });
    expect(parseHash("#/memories/new?trip=a%20b").query.get("trip")).toBe("a b");
    expect(parseHash("#main").path).toBe("/"); // not a route: fall back home
    expect(parseHash("#/trips/abc/plan#today")).toMatchObject({ path: "/trips/abc/plan", anchor: "today" });
    expect(parseHash("#/places/wishes?trip=a#wish-b")).toMatchObject({ path: "/places/wishes", anchor: "wish-b" });
    expect(parseHash("#/places/wishes?trip=a#wish-b").query.get("trip")).toBe("a");
  });

  it("matches patterns and decodes params", () => {
    expect(matchRoute("/trips/:tripId/edit", "/trips/a%20b/edit")).toEqual({ tripId: "a b" });
    expect(matchRoute("/trips/:tripId", "/trips")).toBeNull();
    expect(matchRoute("/trips/new", "/trips/abc")).toBeNull();
    expect(matchRoute("/trips/:tripId", "/trips/%E0%A4%A")).toBeNull(); // broken escape: no match, no crash
  });
});
