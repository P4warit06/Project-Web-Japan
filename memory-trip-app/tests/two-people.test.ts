// Two people change the same thing, and answers that get lost on the way. Through the real Server Actions, with what
// the forms send (components/ui/use-save.ts, FormFrame in components/ui/fields.tsx).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addBudgetItemAction, updateBudgetItemAction } from "@/features/budget/actions";
import { NEW_ID, WAS, onlyChanges, textValues } from "@/features/common/form-values";
import { initialFormState, type FormState } from "@/features/common/types";
import { createMemoryAction, updateMemoryAction } from "@/features/memories/actions";
import { addPackingItemsAction, updatePackingItemAction } from "@/features/packing/actions";
import { createPlaceAction, updatePlaceAction } from "@/features/places/actions";
import { createPlanItemAction, updatePlanItemAction } from "@/features/plan/actions";
import { createTripAction, updateTripAction } from "@/features/trips/actions";
import { addPartner, resetDb, seedTwoCouples, testDb } from "./support/db";

/** Whoever is signed in. */
const session = vi.hoisted(() => ({ user: { id: "", coupleSpaceId: "" } }));
vi.mock("@/features/auth/dal", () => ({ requireMember: async () => session.user }));
vi.mock("@/lib/db", async () => ({ db: (await import("./support/db")).testDb() }));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));

type Fields = Record<string, string>;
type Action = (prev: FormState, form: FormData) => Promise<FormState>;

const db = testDb();
let tripId: string;
let placeId: string;
let memoryId: string;

/** Saves, and tells whether it worked: a form either stays with an answer or leads to another page. */
async function send(action: Action, fields: Fields): Promise<boolean> {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  try {
    return (await action(initialFormState, form)).ok;
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("redirect ")) return true;
    throw err;
  }
}

/** Both have opened the form when it held `was`. Each changes something else, and saves everything the form holds. */
async function bothChange(action: Action, id: string, was: Fields, mine: Fields, theirs: Fields) {
  for (const change of [mine, theirs]) {
    expect(await send(action, { id, ...was, ...change, [WAS]: JSON.stringify(was) })).toBe(true);
  }
}

beforeEach(async () => {
  await resetDb(db);
  const { a } = await seedTwoCouples(db);
  session.user = { id: a.user.id, coupleSpaceId: a.space.id };
  [tripId, placeId, memoryId] = [a.trip.id, a.place.id, a.memory.id];
  await db.trip.update({ where: { id: tripId }, data: { startDate: new Date("2027-04-03"), endDate: new Date("2027-04-05") } });
});

describe("two people who change the same thing at the same time both keep what they changed", () => {
  it("in the plan", async () => {
    const { id } = await db.planItem.create({ data: { tripId, title: "Ramen", day: new Date("2027-04-03") } });
    const was = { title: "Ramen", note: "", day: "2027-04-03", startsAt: "", placeId: "" };
    await bothChange(updatePlanItemAction, id, was, { startsAt: "19:30", placeId }, { title: "Ramen!", day: "2027-04-04" });
    expect(await db.planItem.findUnique({ where: { id } })).toMatchObject({ title: "Ramen!", startsAt: 1170, placeId, day: new Date("2027-04-04") });
  });

  it("in the budget, and an amount never ends up in the other currency", async () => {
    const { id } = await db.budgetItem.create({ data: { tripId, name: "Hotel", category: "stay", currency: "JPY", planned: 30000 } });
    const was = { name: "Hotel", category: "stay", currency: "JPY", planned: "30000", spent: "" };
    await bothChange(updateBudgetItemAction, id, was, { spent: "28000" }, { name: "Ryokan" });
    expect(await db.budgetItem.findUnique({ where: { id } })).toMatchObject({ name: "Ryokan", currency: "JPY", planned: 30000, spent: 28000 });

    await bothChange(updateBudgetItemAction, id, { ...was, name: "Ryokan", spent: "28000" }, { currency: "THB", planned: "6500", spent: "" }, { spent: "29000" });
    expect(await db.budgetItem.findUnique({ where: { id } })).toMatchObject({ currency: "JPY", planned: 30000, spent: 29000 });
  });

  it("in the packing list", async () => {
    const partner = await addPartner(db, session.user.coupleSpaceId);
    const { id } = await db.packingItem.create({ data: { tripId, name: "Sun cream" } });
    await bothChange(updatePackingItemAction, id, { name: "Sun cream", carrierId: "" }, { carrierId: partner.id }, { name: "Sun cream 50+" });
    expect(await db.packingItem.findUnique({ where: { id } })).toMatchObject({ name: "Sun cream 50+", carrierId: partner.id });
  });

  it("in a memory: its text, mood and tags", async () => {
    const was = { title: "Memory A", content: "text", happenedAt: "2026-03-01T10:00", mood: "", tags: "food" };
    await bothChange(updateMemoryAction, memoryId, was, { content: "text\r\nand more", mood: "happy" }, { title: "New title", tags: "food, night" });
    const memory = await db.memoryEntry.findUnique({ where: { id: memoryId }, include: { tags: { orderBy: { name: "asc" } } } });
    expect(memory).toMatchObject({ title: "New title", mood: "happy", tags: [{ name: "food" }, { name: "night" }] });
    expect(memory!.content).toContain("and more");
  });

  it("in a place, where the two numbers of a coordinate stay together", async () => {
    const was = { name: "Place A", address: "", note: "", latitude: "", longitude: "" };
    await bothChange(updatePlaceAction, placeId, was, { note: "Closed on Mondays" }, { latitude: "35.1", longitude: "139.1" });
    await bothChange(updatePlaceAction, placeId, { ...was, latitude: "35.1", longitude: "139.1" }, { address: "Kyoto" }, { latitude: "36.2" });
    expect(await db.place.findUnique({ where: { id: placeId } })).toMatchObject({ address: "Kyoto", note: "Closed on Mondays", latitude: 36.2, longitude: 139.1 });
  });

  it("in a trip", async () => {
    const was = { title: "Trip A", description: "", startDate: "2027-04-03", endDate: "2027-04-05" };
    await bothChange(updateTripAction, tripId, was, { description: "Spring" }, { startDate: "2027-04-04", endDate: "2027-04-06" });
    expect(await db.trip.findUnique({ where: { id: tripId } })).toMatchObject({ description: "Spring", startDate: new Date("2027-04-04"), endDate: new Date("2027-04-06") });
  });

  it("and without what the form held at first, or with something unreadable there, everything is saved", async () => {
    for (const was of [undefined, "", "no JSON", "[1]", "null", '{"name":7}']) {
      await db.place.update({ where: { id: placeId }, data: { name: "Old", note: "Old" } });
      expect(await send(updatePlaceAction, { id: placeId, name: "New", note: "", ...(was === undefined ? {} : { [WAS]: was }) })).toBe(true);
      expect(await db.place.findUnique({ where: { id: placeId } })).toMatchObject({ name: "New", note: null });
    }
  });
});

describe("the same thing sent again, because the first answer got lost, is there once", () => {
  const newId = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
  const twice = async (action: Action, fields: Fields, count: () => Promise<number>, added = 1) => {
    const before = await count();
    expect([await send(action, { ...fields, [NEW_ID]: newId }), await send(action, { ...fields, [NEW_ID]: newId })]).toEqual([true, true]);
    expect((await count()) - before).toBe(added);
    // Without an id, or with one that is none, it is simply written.
    expect([await send(action, fields), await send(action, { ...fields, [NEW_ID]: "../x" })]).toEqual([true, true]);
    expect((await count()) - before).toBe(3 * added);
  };

  it("for all that can be written down", async () => {
    await twice(createTripAction, { title: "New" }, () => db.trip.count());
    await twice(createPlaceAction, { tripId, name: "New" }, () => db.place.count());
    await twice(createMemoryAction, { tripId, title: "New", content: "x", happenedAt: "2027-04-03T10:00", tags: "a, b" }, () => db.memoryEntry.count());
    await twice(createPlanItemAction, { tripId, title: "New", day: "2027-04-03" }, () => db.planItem.count());
    await twice(addBudgetItemAction, { tripId, name: "New", category: "food", currency: "JPY", planned: "1" }, () => db.budgetItem.count());
    await twice(addPackingItemsAction, { tripId, names: "a, b, c" }, () => db.packingItem.count(), 3);
  });

  it("and what the other person has changed in it meanwhile stays", async () => {
    const fields = { tripId, title: "New", [NEW_ID]: newId };
    await send(createPlanItemAction, fields);
    await db.planItem.update({ where: { id: newId }, data: { title: "Changed" } });
    expect(await send(createPlanItemAction, fields)).toBe(true);
    expect(await db.planItem.findMany({ select: { title: true } })).toEqual([{ title: "Changed" }]);
  });

  it("SECURITY: the id of something in another book neither shows nor changes it", async () => {
    const other = await db.trip.findFirstOrThrow({ where: { id: { not: tripId } } });
    await db.place.create({ data: { id: newId, tripId: other.id, name: "Secret" } });
    await db.planItem.create({ data: { id: newId, tripId: other.id, title: "Secret" } });
    await expect(send(createPlaceAction, { tripId, name: "Mine", [NEW_ID]: newId })).rejects.toThrow(/unique/i);
    await expect(send(createPlanItemAction, { tripId, title: "Mine", [NEW_ID]: newId })).rejects.toThrow(/unique/i);
    expect(await db.place.findUnique({ where: { id: newId } })).toMatchObject({ name: "Secret", tripId: other.id });
    expect(await db.planItem.findUnique({ where: { id: newId } })).toMatchObject({ title: "Secret", tripId: other.id });
  });
});

describe("the helpers", () => {
  it("finds what has changed; line breaks of a form count as those of a text field", () => {
    const was = { a: "1\n2", b: ["x"], c: new Date(0), d: null as string | null };
    expect(onlyChanges({ a: "1\r\n2", b: ["x"], c: new Date(0), d: null }, was)).toEqual({});
    expect(onlyChanges({ a: "1", b: ["x", "y"], c: new Date(1), d: "" }, was)).toEqual({ a: "1", b: ["x", "y"], c: new Date(1), d: "" });
    expect(onlyChanges({ ...was, a: "new" }, was, ["a", "d"])).toEqual({ a: "new", d: null });
  });

  it("reads long texts in full: whether something is too long is for the rules of each form to say", () => {
    const form = new FormData();
    form.set("content", "x".repeat(12_000));
    form.set("$ACTION_ID", "internal");
    expect(textValues(form)).toEqual({ content: "x".repeat(12_000) });
  });

});
