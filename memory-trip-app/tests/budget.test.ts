// The budget: reading amounts, adding them up exactly, and who may change what.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addBudgetItemAction,
  deleteBudgetItemAction,
  setRateAction,
  updateBudgetItemAction,
} from "@/features/budget/actions";
import { addBudgetItemFor, getBudgetFor, type BudgetItemInput } from "@/features/budget/core";
import { amountToText, parseAmount } from "@/features/budget/money";
import { getBudget } from "@/features/budget/service";
import { leftOf, sumsInBaht, sumsOf } from "@/features/budget/sums";
import { MAX_BUDGET_ITEMS, type Currency } from "@/features/budget/types";
import { initialFormState, type FormState } from "@/features/common/types";
import { leaveBookFor } from "@/features/privacy/core";
import { deleteTripFor, updateTripFor } from "@/features/trips/core";
import { createPrismaClient } from "@/lib/db-client";
import { addPartner, resetDb, seedTwoCouples, testDb } from "./support/db";

/** Whoever is signed in. */
const session = vi.hoisted(() => ({ user: { id: "", coupleSpaceId: "" } }));
vi.mock("@/features/auth/dal", () => ({ requireMember: async () => session.user }));
vi.mock("@/lib/db", async () => ({ db: (await import("./support/db")).testDb() }));
vi.mock("next/cache", () => ({ refresh: () => {} }));

describe("reading an amount", () => {
  const yen = (text: string) => parseAmount(text, "JPY");
  const baht = (text: string) => parseAmount(text, "THB");

  it("understands what people type", () => {
    for (const [text, amount] of [["12500", 12500], ["12,500", 12500], ["¥12,500", 12500], ["12,500 ¥", 12500], ["￥１２０", 120], ["๑๒๐", 120], ["๑,๒๐๐", 1200], ["0", 0], ["007", 7]] as const) {
      expect([text, yen(text)]).toEqual([text, { amount }]);
    }
    for (const [text, satang] of [["12500.50", 1250050], ["฿350", 35000], ["฿ 350", 35000], ["350฿", 35000], ["1,234,567.89", 123456789], ["0.05", 5], ["0.5", 50], ["๓๕๐.๒๕", 35025], [" 350 ", 35000]] as const) {
      expect([text, baht(text)]).toEqual([text, { amount: satang }]);
    }
  });

  it("is exact where fractions are not", () => {
    // 1.15 * 100 is 114.99999999999999, and 8.2 * 100 is 819.9999999999999
    expect([baht("1.15"), baht("8.2"), baht("4.35"), baht("9999998.99")]).toEqual([{ amount: 115 }, { amount: 820 }, { amount: 435 }, { amount: 999999899 }]);
  });

  it("refuses what is not clearly an amount", () => {
    const unclear = ["-5", "−5", "+5", "1e5", "0x10", "12,50", "1,2500", ",500", "1,,000", "12 500", "1.2.3", "12.", ".5", ".", "abc", "350 บาท", "Infinity", "NaN", "¥", "¥¥5"];
    for (const text of unclear) {
      expect([text, yen(text)]).toEqual([text, { error: "errors.amount" }]);
      expect([text, baht(text)]).toEqual([text, { error: "errors.amount" }]);
    }
    expect(yen("฿350")).toEqual({ error: "errors.amount" }); // the wrong currency is chosen
    expect(baht("¥350")).toEqual({ error: "errors.amount" });
  });

  it("knows how many decimals a currency has", () => {
    expect([yen("12.5"), yen("12.00")]).toEqual([{ error: "errors.amountYen" }, { error: "errors.amountYen" }]);
    expect([baht("12.345"), baht("12.500")]).toEqual([{ error: "errors.amountSatang" }, { error: "errors.amountSatang" }]);
  });

  it("stops at 9,999,999, however long the number is", () => {
    expect([yen("9,999,999"), baht("9,999,999.00")]).toEqual([{ amount: 9_999_999 }, { amount: 999_999_900 }]);
    for (const text of ["10,000,000", "9".repeat(39)]) {
      expect([yen(text), baht(text)]).toEqual([{ error: "errors.amountTooLarge" }, { error: "errors.amountTooLarge" }]);
    }
    expect(baht("9,999,999.01")).toEqual({ error: "errors.amountTooLarge" });
  });

  it("comes back as it was typed", () => {
    for (const [amount, currency, text] of [[12500, "JPY", "12500"], [35000, "THB", "350"], [35050, "THB", "350.50"], [5, "THB", "0.05"], [0, "THB", "0"], [999_999_900, "THB", "9999999"]] as const) {
      expect(amountToText(amount, currency)).toBe(text);
      expect(parseAmount(text, currency)).toEqual({ amount });
    }
    expect(amountToText(null, "JPY")).toBe("");
  });
});

describe("adding up", () => {
  const line = (currency: Currency, planned: number | null, spent: number | null) => ({ currency, planned, spent });

  it("keeps the currencies apart, and tells 'nothing' from 0", () => {
    const items = [line("JPY", 1000, null), line("JPY", 500, 700), line("THB", null, 35050), line("THB", null, 0)];
    expect(sumsOf(items, "JPY")).toEqual({ planned: 1500, spent: 700 });
    expect(sumsOf(items, "THB")).toEqual({ planned: null, spent: 35050 });
    expect(sumsOf([], "JPY")).toEqual({ planned: null, spent: null });
  });

  it("what is left: money that nobody had planned is spent too, and without a plan there is nothing left or over", () => {
    expect(leftOf(sumsOf([line("JPY", 1000, 400), line("JPY", null, 100)], "JPY"))).toBe(500);
    expect(leftOf(sumsOf([line("JPY", 1000, 900), line("JPY", null, 300)], "JPY"))).toBe(-200);
    expect(leftOf({ planned: 1000, spent: null })).toBe(1000);
    expect(leftOf({ planned: 1000, spent: 1000 })).toBe(0);
    expect(leftOf({ planned: null, spent: 700 })).toBeNull();
  });

  it("rounds the whole sum once, half a satang up", () => {
    // 1 yen at 22.50 baht for 100 yen is 22.5 satang. Two of them are 45, not 23 + 23.
    expect(sumsInBaht([line("JPY", 1, 1), line("JPY", 1, null)], 2250)).toEqual({ planned: 45, spent: 23 });
    expect(sumsInBaht([line("JPY", 1, null)], 2249)).toEqual({ planned: 22, spent: null });
    expect(sumsInBaht([line("JPY", 12_500, 9_800), line("THB", 100_00, 50_25)], 2290)).toEqual({ planned: 296_250, spent: 229_445 });
  });

  it("the three figures of the total always fit together", () => {
    const sums = sumsInBaht([line("JPY", 3, 1)], 2250); // exactly 67.5 and 22.5 satang
    expect([sums, leftOf(sums)]).toEqual([{ planned: 68, spent: 23 }, 45]);
  });

  it("stays exact with 200 of the largest amounts and the highest rate", () => {
    const items = Array.from({ length: MAX_BUDGET_ITEMS }, () => line("JPY", 9_999_999, 9_999_999));
    expect(sumsInBaht(items, 100_000)).toEqual({ planned: 1_999_999_800_000, spent: 1_999_999_800_000 });
  });
});

describe("in the database", () => {
  const db = testDb();
  const second = createPrismaClient(process.env.TEST_DATABASE_URL!); // the other phone
  afterAll(() => second.$disconnect());

  type Person = { id: string; coupleSpaceId: string };
  let tripId: string;
  let book: string;
  let [alex, sam, stranger]: Person[] = [];
  let strangersTrip: string;

  beforeEach(async () => {
    await resetDb(db);
    const { a, b } = await seedTwoCouples(db);
    [tripId, book, strangersTrip] = [a.trip.id, a.space.id, b.trip.id];
    alex = { id: a.user.id, coupleSpaceId: book };
    sam = { id: (await addPartner(db, book, "Sam")).id, coupleSpaceId: book };
    stranger = { id: b.user.id, coupleSpaceId: b.space.id };
  });

  type Action = (prev: FormState, form: FormData) => Promise<FormState>;
  /** Sends a form as this person. */
  async function send(user: Person, action: Action, fields: Record<string, string>) {
    session.user = user;
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    return action(initialFormState, form);
  }
  const hotel = { name: "Hotel", category: "stay", currency: "JPY", planned: "50,000", spent: "" };
  const add = (user: Person, fields: Record<string, string> = {}) => send(user, addBudgetItemAction, { tripId, ...hotel, ...fields });
  const lines = () => db.budgetItem.findMany({ where: { tripId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  const rate = async () => (await db.trip.findUniqueOrThrow({ where: { id: tripId } })).satangPer100Yen;
  const errorsOf = async (fields: Record<string, string>) => (await add(alex, fields)).fieldErrors;

  it("both people add, change and delete lines", async () => {
    expect(await add(alex)).toEqual({ ok: true });
    expect(await add(sam, { name: "Flights", category: "travel", currency: "THB", planned: "๑๒,๐๐๐", spent: "฿11,890.50" })).toEqual({ ok: true });
    const [first, flights] = await lines();
    expect(first).toMatchObject({ name: "Hotel", category: "stay", currency: "JPY", planned: 50000, spent: null });
    expect(flights).toMatchObject({ currency: "THB", planned: 1_200_000, spent: 1_189_050 });

    expect(await send(sam, updateBudgetItemAction, { id: first.id, ...hotel, planned: "", spent: "48,200" })).toEqual({ ok: true });
    expect(await send(alex, deleteBudgetItemAction, { id: flights.id })).toEqual({ ok: true });
    expect(await lines()).toEqual([{ ...first, planned: null, spent: 48200 }]);
    expect(await send(sam, updateBudgetItemAction, { id: flights.id, ...hotel })).toEqual({ ok: false, formError: "errors.notFound" });
  });

  it("says at each field what is wrong with it, and gives the text back", async () => {
    expect(await errorsOf({ planned: "", spent: " " })).toEqual({ planned: "errors.amountMissing" });
    expect(await errorsOf({ planned: "12.5", spent: "abc" })).toEqual({ planned: "errors.amountYen", spent: "errors.amount" });
    expect(await errorsOf({ currency: "THB", planned: "1.234" })).toEqual({ planned: "errors.amountSatang" });
    expect(await errorsOf({ planned: "10,000,000" })).toEqual({ planned: "errors.amountTooLarge" });
    expect(await errorsOf({ name: " " })).toEqual({ name: "errors.required" });
    expect(await errorsOf({ name: "x".repeat(81) })).toEqual({ name: "errors.tooLong" });
    expect(await errorsOf({ category: "bribes", currency: "USD" })).toEqual({ category: "errors.invalid", currency: "errors.invalid" });
    expect((await add(alex, { planned: "12.5" })).values).toMatchObject({ name: "Hotel", planned: "12.5" });
    expect(await lines()).toEqual([]);
  });

  it("keeps the rate the couple typed in, and forgets it again", async () => {
    for (const [typed, satang] of [["22.90", 2290], ["1", 100], ["1,000", 100_000], ["", null], ["๒๓", 2300]] as const) {
      expect(await send(sam, setRateAction, { tripId, rate: typed })).toEqual({ ok: true });
      expect(await rate()).toBe(satang);
    }
    for (const [typed, error] of [["0", "errors.rateRange"], ["0.21", "errors.rateRange"], ["0.2145", "errors.rateRange"], ["฿0.2145", "errors.rateRange"], ["๐.๒๑๔๕", "errors.rateRange"], ["0.99", "errors.rateRange"], ["1,000.01", "errors.rateRange"], ["99999999", "errors.rateRange"], ["22.905", "errors.amountSatang"], ["-1", "errors.amount"], ["1e2", "errors.amount"]]) {
      expect((await send(alex, setRateAction, { tripId, rate: typed })).fieldErrors).toEqual({ rate: error });
    }
    await updateTripFor(db, book, tripId, { title: "New title", description: null, startDate: null, endDate: null });
    expect(await rate()).toBe(2300);
  });

  it("holds 200 lines, also when both add at the same moment", async () => {
    const row = { tripId, name: "n", category: "food", currency: "JPY", planned: 1 };
    await db.budgetItem.createMany({ data: Array.from({ length: MAX_BUDGET_ITEMS - 2 }, () => row) });
    const input: BudgetItemInput = { name: "n", category: "food", currency: "JPY", planned: 1, spent: null, paidById: null, paidForId: null };
    const results = await Promise.all([db, second, db, second, db].map((client) => addBudgetItemFor(client, book, tripId, input)));
    expect(results.sort()).toEqual(["added", "added", "full", "full", "full"]);
    expect(await lines()).toHaveLength(MAX_BUDGET_ITEMS);
    expect(await add(alex)).toEqual({ ok: false, formError: "errors.budgetFull" });
  });

  it("SECURITY: another couple cannot read, add, change or delete a line, or set the rate", async () => {
    await add(alex);
    await send(alex, setRateAction, { tripId, rate: "23" });
    const before = await lines();
    const [{ id }] = before;
    const notFound = { ok: false, formError: "errors.notFound" };
    expect(await add(stranger)).toEqual(notFound);
    expect(await send(stranger, updateBudgetItemAction, { id, ...hotel, name: "Hacked" })).toEqual(notFound);
    expect(await send(stranger, setRateAction, { tripId, rate: "1" })).toEqual(notFound);
    await send(stranger, deleteBudgetItemAction, { id }); // says "gone", which is all a stranger learns
    expect([await lines(), await rate()]).toEqual([before, 2300]);
    expect(await getBudget(tripId)).toBeNull();
    session.user = sam;
    expect(await getBudget(tripId)).toMatchObject({ satangPer100Yen: 2300, items: [{ name: "Hotel", planned: 50000 }] });
  });

  it("stays when one person leaves the book, and goes with the trip", async () => {
    await add(sam);
    await db.budgetItem.create({ data: { tripId: strangersTrip, name: "Theirs", category: "food", currency: "THB", spent: 1 } });
    await leaveBookFor(db, { coupleSpaceId: book, userId: sam.id }, { alone: false, deleteMyPhotos: true });
    expect((await getBudgetFor(db, book, tripId))?.items).toHaveLength(1);
    await deleteTripFor(db, { coupleSpaceId: book, userId: alex.id }, tripId);
    expect((await db.budgetItem.findMany()).map((item) => item.name)).toEqual(["Theirs"]);
    expect(await add(alex)).toEqual({ ok: false, formError: "errors.notFound" });
  });
});
