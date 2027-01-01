// Who paid what: the sums, checked by hand, and who may write down what.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Person } from "@/features/auth/types";
import {
  addBudgetItemAction,
  addPaybackAction,
  deletePaybackAction,
  updateBudgetItemAction,
} from "@/features/budget/actions";
import { addPaybackFor, getBudgetFor } from "@/features/budget/core";
import { owedIn, type Debt } from "@/features/budget/owed";
import { sumsOf } from "@/features/budget/sums";
import { MAX_BUDGET_ITEMS, MAX_PAYBACKS, type BudgetDTO, type Currency } from "@/features/budget/types";
import { initialFormState, type FormState } from "@/features/common/types";
import { leaveBookFor } from "@/features/privacy/core";
import { deleteTripFor } from "@/features/trips/core";
import { createPrismaClient } from "@/lib/db-client";
import { addPartner, resetDb, seedTwoCouples, testDb } from "./support/db";

/** Whoever is signed in. */
const session = vi.hoisted(() => ({ user: { id: "", coupleSpaceId: "" } }));
vi.mock("@/features/auth/dal", () => ({ requireMember: async () => session.user }));
vi.mock("@/lib/db", async () => ({ db: (await import("./support/db")).testDb() }));
vi.mock("next/cache", () => ({ refresh: () => {} }));

const BOTH = null;

describe("who owes whom", () => {
  const people: Person[] = [{ id: "a", name: "Alex" }, { id: "s", name: "Sam" }];
  const [ALEX, SAM] = ["a", "s"];

  const paid = (spent: number | null, paidById: string | null, paidForId: string | null = BOTH, currency: Currency = "JPY") => ({
    id: "", tripId: "", name: "", category: "food" as const, currency, planned: 999_999, spent, paidById, paidForId,
  });
  const gave = (fromId: string, amount: number, currency: Currency = "JPY") => ({ id: "", fromId, currency, amount });
  const budget = (items: BudgetDTO["items"], paybacks: BudgetDTO["paybacks"] = [], satangPer100Yen: number | null = null) =>
    ({ items, paybacks, satangPer100Yen, people });
  const inWords = ({ from, to, amount, currency }: Debt) => `${from.name} owes ${to.name} ${amount} ${currency}`;
  /** What is open, in words. */
  const open = (...args: Parameters<typeof budget>) => owedIn(budget(...args))?.open.map(inWords);

  it("for both means half each, whoever paid, and for one means all of it", () => {
    const table = [BOTH, ALEX, SAM].map((by) => [BOTH, ALEX, SAM].map((paidFor) => open([paid(100, by, paidFor), paid(0, ALEX)])));
    expect(table).toEqual([
      // for both                     for Alex                       for Sam
      [[], ["Alex owes Sam 50 JPY"], ["Sam owes Alex 50 JPY"]], // both paid
      [["Sam owes Alex 50 JPY"], [], ["Sam owes Alex 100 JPY"]], // Alex paid
      [["Alex owes Sam 50 JPY"], ["Alex owes Sam 100 JPY"], []], // Sam paid
    ]);
  });

  it("what each has paid for the other is set off", () => {
    expect(open([paid(300, ALEX), paid(100, SAM)])).toEqual(["Sam owes Alex 100 JPY"]);
    expect(open([paid(300, ALEX), paid(100, SAM), paid(150, SAM, ALEX)])).toEqual(["Alex owes Sam 50 JPY"]);
    expect(open([paid(300, ALEX), paid(300, SAM)])).toEqual([]);
  });

  it("only what was spent counts, not what is planned", () => {
    expect(open([paid(null, ALEX), paid(0, ALEX)])).toEqual([]);
  });

  it("half a yen is dropped at the end, and only there", () => {
    expect(open([paid(101, ALEX)])).toEqual(["Sam owes Alex 50 JPY"]); // 50.5
    expect(open([paid(101, SAM)])).toEqual(["Alex owes Sam 50 JPY"]); // the same the other way round
    expect(open([paid(101, ALEX), paid(101, ALEX)])).toEqual(["Sam owes Alex 101 JPY"]); // 50.5 + 50.5
    expect(open([paid(1, ALEX)])).toEqual([]);
    expect(open([paid(101, ALEX, BOTH, "THB")])).toEqual(["Sam owes Alex 50 THB"]); // satang
  });

  it("money given back lowers the debt, also when it was too much", () => {
    const meal = [paid(1000, ALEX)];
    expect(open(meal, [gave(SAM, 200)])).toEqual(["Sam owes Alex 300 JPY"]);
    expect(open(meal, [gave(SAM, 200), gave(SAM, 300)])).toEqual([]);
    expect(open(meal, [gave(SAM, 600)])).toEqual(["Alex owes Sam 100 JPY"]);
    expect(open(meal, [gave(SAM, 600), gave(ALEX, 100)])).toEqual([]);
    expect(open(meal, [gave(ALEX, 100)])).toEqual(["Sam owes Alex 600 JPY"]); // lent on top
    expect(open([], [gave(SAM, 5000, "THB")])).toEqual(["Alex owes Sam 5000 THB"]); // money for the trip, before it
  });

  it("is no spending: the sums of the budget stay as they are", () => {
    const { items } = budget([paid(1000, ALEX)], [gave(SAM, 500)]);
    expect(sumsOf(items, "JPY")).toEqual({ planned: 999_999, spent: 1000 });
  });

  it("yen and baht stand apart until there is a rate", () => {
    const items = [paid(20_000, ALEX), paid(3000_00, SAM, BOTH, "THB")];
    expect(open(items)).toEqual(["Sam owes Alex 10000 JPY", "Alex owes Sam 150000 THB"]);
    // 10,000 yen at 22.90 baht for 100 yen are 2,290 baht; less 1,500 baht
    const owed = owedIn(budget(items, [], 2290))!;
    expect(owed.open.map(inWords)).toEqual(["Sam owes Alex 79000 THB"]);
    expect(owed.madeOf.map(inWords)).toEqual(["Sam owes Alex 10000 JPY", "Alex owes Sam 150000 THB"]);
    expect(owed.inBaht).toBeNull();
  });

  it("with a rate, a debt in yen alone is said in baht too, and one in baht alone is just that", () => {
    const yen = owedIn(budget([paid(25_000, ALEX)], [], 2290))!;
    expect([yen.open.map(inWords), yen.madeOf, yen.inBaht && inWords(yen.inBaht)]).toEqual([["Sam owes Alex 12500 JPY"], [], "Sam owes Alex 286250 THB"]);
    const baht = owedIn(budget([paid(600_00, SAM, BOTH, "THB")], [], 2290))!;
    expect([baht.open.map(inWords), baht.madeOf, baht.inBaht]).toEqual([["Alex owes Sam 30000 THB"], [], null]);
  });

  it("the sum in baht is rounded to the nearest satang, as in the bill above it, and half a satang is dropped", () => {
    const inBaht = (yen: number, rate: number) => [ALEX, SAM].map((by) => owedIn(budget([paid(yen, by, by === ALEX ? SAM : ALEX)], [], rate))!.inBaht?.amount);
    expect(inBaht(3, 2290)).toEqual([69, 69]); // 68.7
    expect(inBaht(7, 2290)).toEqual([160, 160]); // 160.3
    expect(inBaht(1, 2250)).toEqual([22, 22]); // 22.5
    const both = [paid(3, ALEX, SAM), paid(100, SAM, ALEX, "THB")];
    expect(open(both, [], 2290)).toEqual(["Alex owes Sam 31 THB"]); // 31.3
  });

  it("a debt in yen can be given back in baht", () => {
    const owed = owedIn(budget([paid(25_000, ALEX)], [gave(SAM, 2862_50, "THB")], 2290))!;
    expect(owed.open).toEqual([]);
    expect(owed.madeOf.map(inWords)).toEqual(["Sam owes Alex 12500 JPY", "Alex owes Sam 286250 THB"]);
  });

  it("says nothing to somebody who is alone, or to a couple that does not use it", () => {
    expect(owedIn({ ...budget([paid(1000, ALEX)], [gave(ALEX, 1)]), people: people.slice(0, 1) })).toBeNull();
    expect(owedIn(budget([paid(1000, BOTH), paid(null, BOTH)]))).toBeNull();
    expect(owedIn(budget([]))).toBeNull();
  });

  it("whoever gives back what the page says owes nothing any more (1000 trips by chance)", () => {
    let seed = 20270101;
    const chance = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
    const one = <T,>(list: readonly T[]) => list[chance(list.length)];
    for (let trip = 0; trip < 1000; trip++) {
      const items = Array.from({ length: 1 + chance(12) }, () =>
        paid(chance(one([10, 2000, 9_999_999])), one([BOTH, ALEX, SAM]), one([BOTH, ALEX, SAM]), one(["JPY", "THB"] as const)),
      );
      items.push(paid(1, ALEX));
      const before = Array.from({ length: chance(3) }, () => gave(one([ALEX, SAM]), 1 + chance(3000), one(["JPY", "THB"] as const)));
      const rate = one([null, 2290, 2151, 100, 99_999]);
      const now = owedIn(budget(items, before, rate))!;
      const inYenOrBaht = [now.open, ...(now.inBaht ? [[now.inBaht]] : [])];
      for (const debts of inYenOrBaht) {
        const givenBack = debts.map(({ from, amount, currency }) => gave(from.id, amount, currency));
        expect([items, before, rate, owedIn(budget(items, [...before, ...givenBack], rate))?.open]).toEqual([items, before, rate, []]);
      }
    }
  });

  it("stays exact with the largest amounts and the highest rate", () => {
    const items = (["JPY", "THB"] as const).flatMap((currency) =>
      Array.from({ length: MAX_BUDGET_ITEMS / 2 }, () => paid(currency === "JPY" ? 9_999_999 : 999_999_900, ALEX, SAM, currency)),
    );
    // 999,999,900 yen at 1,000 baht for 100 yen, and 999,999,900 baht
    expect(open(items, [], 100_000)).toEqual([`Sam owes Alex ${999_999_900_000 + 99_999_990_000} THB`]);
  });
});

describe("in the database", () => {
  const db = testDb();
  const second = createPrismaClient(process.env.TEST_DATABASE_URL!); // the other phone
  afterAll(() => second.$disconnect());

  type Member = { id: string; coupleSpaceId: string };
  let tripId: string;
  let book: string;
  let [alex, sam, stranger]: Member[] = [];
  let strangersTrip: string;

  beforeEach(async () => {
    await resetDb(db);
    const { a, b } = await seedTwoCouples(db);
    [tripId, book, strangersTrip] = [a.trip.id, a.space.id, b.trip.id];
    alex = { id: a.user.id, coupleSpaceId: book };
    sam = { id: (await addPartner(db, book, "Sam")).id, coupleSpaceId: book };
    stranger = { id: b.user.id, coupleSpaceId: b.space.id };
  });

  /** Sends a form as this person. */
  async function send(user: Member, action: (prev: FormState, form: FormData) => Promise<FormState>, fields: Record<string, string>) {
    session.user = user;
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    return action(initialFormState, form);
  }
  const hotel = { name: "Hotel", category: "stay", currency: "JPY", planned: "", spent: "50,000" };
  const line = () => db.budgetItem.findFirstOrThrow({ where: { tripId } });
  const paybacks = () => db.payback.findMany({ where: { tripId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  const newest = async () => (await paybacks()).at(-1)?.id ?? "";
  /** Sam gives back 25,000 yen, as the page of whoever writes it down says. */
  const giveBack = async (user: Member, fields: Record<string, string> = {}) =>
    send(user, addPaybackAction, { tripId, fromId: sam.id, currency: "JPY", amount: "25,000", last: await newest(), ...fields });
  const owes = async () => owedIn((await getBudgetFor(db, book, tripId))!)?.open.map(({ from, amount }) => [from.name, amount]);
  const error = (formError: string) => ({ ok: false, formError });

  it("a line says who paid and for whom, and nothing chosen means both", async () => {
    await send(alex, addBudgetItemAction, { tripId, ...hotel });
    expect(await line()).toMatchObject({ paidById: null, paidForId: null });
    expect(await owes()).toBeUndefined();

    const { id } = await line();
    const both = { ...hotel, paidById: "", paidForId: "" };
    expect(await send(sam, updateBudgetItemAction, { id, ...both, paidById: alex.id, was: JSON.stringify(both) })).toEqual({ ok: true });
    expect(await owes()).toEqual([["Sam", 25_000]]);
    expect(await send(sam, updateBudgetItemAction, { id, ...both, paidById: alex.id, paidForId: sam.id })).toEqual({ ok: true });
    expect(await owes()).toEqual([["Sam", 50_000]]);
    expect(await send(alex, updateBudgetItemAction, { id, ...both })).toEqual({ ok: true });
    expect(await line()).toMatchObject({ paidById: null, paidForId: null });
  });

  it("SECURITY: nobody outside the book can be named, neither on a line nor as the one who gave money back", async () => {
    await send(alex, addBudgetItemAction, { tripId, ...hotel, paidById: alex.id });
    const before = await line();
    const gone = error("errors.personGone");
    for (const field of ["paidById", "paidForId"]) {
      for (const id of [stranger.id, "nobody"]) {
        expect(await send(alex, addBudgetItemAction, { tripId, ...hotel, [field]: id })).toEqual(gone);
        expect(await send(alex, updateBudgetItemAction, { id: before.id, ...hotel, paidById: alex.id, [field]: id })).toEqual(gone);
      }
    }
    expect(await giveBack(sam, { fromId: stranger.id })).toEqual(gone);
    expect([await db.budgetItem.findMany({ where: { tripId } }), await paybacks()]).toEqual([[before], []]);
  });

  it("SECURITY: another couple cannot read, write or delete a payback", async () => {
    await giveBack(sam);
    const before = await paybacks();
    expect(await giveBack(stranger, { fromId: stranger.id })).toEqual(error("errors.notFound"));
    expect(await giveBack(stranger, { fromId: sam.id })).toEqual(error("errors.notFound"));
    await send(stranger, deletePaybackAction, { id: before[0].id }); // says "gone", which is all a stranger learns
    expect(await paybacks()).toEqual(before);
    expect(await getBudgetFor(db, stranger.coupleSpaceId, tripId)).toBeNull();
    expect((await getBudgetFor(db, stranger.coupleSpaceId, strangersTrip))?.paybacks).toEqual([]);
  });

  it("two people change the same line at once, and nothing is lost", async () => {
    await send(alex, addBudgetItemAction, { tripId, ...hotel });
    const { id } = await line();
    const was = { ...hotel, paidById: "", paidForId: "" };
    await Promise.all([
      send(alex, updateBudgetItemAction, { id, ...was, paidById: alex.id, was: JSON.stringify(was) }),
      send(sam, updateBudgetItemAction, { id, ...was, paidForId: sam.id, was: JSON.stringify(was) }),
    ]);
    await send(sam, updateBudgetItemAction, { id, ...was, spent: "60,000", was: JSON.stringify(was) });
    expect(await line()).toMatchObject({ spent: 60_000, paidById: alex.id, paidForId: sam.id });
  });

  it("somebody who is alone in the book is not asked, and changes nothing about who paid", async () => {
    await send(alex, addBudgetItemAction, { tripId, ...hotel, paidById: sam.id });
    const { id } = await line();
    // The form of an older page does not have these fields.
    await send(alex, updateBudgetItemAction, { id, ...hotel, name: "Ryokan", was: JSON.stringify(hotel) });
    expect(await line()).toMatchObject({ name: "Ryokan", paidById: sam.id });
  });

  it("money given back is written down, lowers the debt, and can be deleted again", async () => {
    await send(alex, addBudgetItemAction, { tripId, ...hotel, paidById: alex.id });
    expect(await giveBack(sam, { amount: "๒๐,๐๐๐" })).toEqual({ ok: true });
    expect(await owes()).toEqual([["Sam", 5_000]]);
    expect(await giveBack(alex, { amount: "¥5000" })).toEqual({ ok: true });
    expect(await owes()).toEqual([]);
    const [first] = await paybacks();
    expect(await send(alex, deletePaybackAction, { id: first.id })).toEqual({ ok: true });
    expect(await send(sam, deletePaybackAction, { id: first.id })).toEqual({ ok: true }); // both tapped: it is gone
    expect(await owes()).toEqual([["Sam", 20_000]]);
  });

  it("says at each field what is wrong with it", async () => {
    const wrong = async (fields: Record<string, string>) => (await giveBack(sam, fields)).fieldErrors;
    expect(await wrong({ amount: "" })).toEqual({ amount: "errors.required" });
    expect(await wrong({ amount: "0" })).toEqual({ amount: "errors.required" });
    expect(await wrong({ amount: "-5" })).toEqual({ amount: "errors.amount" });
    expect(await wrong({ amount: "12.5" })).toEqual({ amount: "errors.amountYen" });
    expect(await wrong({ amount: "1.234", currency: "THB" })).toEqual({ amount: "errors.amountSatang" });
    expect(await wrong({ amount: "10,000,000" })).toEqual({ amount: "errors.amountTooLarge" });
    expect(await wrong({ fromId: "", amount: "" })).toEqual({ fromId: "errors.required", amount: "errors.required" });
    expect(await wrong({ currency: "USD" })).toEqual({ currency: "errors.invalid" });
    expect(await paybacks()).toEqual([]);
  });

  it("a lost answer does not write the money down twice", async () => {
    const again = { newId: crypto.randomUUID(), last: "" };
    expect([await giveBack(sam, again), await giveBack(sam, again)]).toEqual([{ ok: true }, { ok: true }]);
    expect(await paybacks()).toHaveLength(1);
  });

  it("both write down the same money: the second one is asked to look first", async () => {
    const seen = { last: await newest() };
    expect(await giveBack(sam, seen)).toEqual({ ok: true });
    expect(await giveBack(alex, seen)).toEqual(error("errors.paybackNew"));
    expect(await paybacks()).toHaveLength(1);
    expect(await giveBack(alex)).toEqual({ ok: true }); // they have looked, and theirs is another one
    expect(await paybacks()).toHaveLength(2);

    const input = { fromId: sam.id, currency: "JPY" as const, amount: 1 };
    const last = await newest();
    const atOnce = await Promise.all([db, second, db, second].map((client) => addPaybackFor(client, book, tripId, input, { last })));
    expect(atOnce.sort()).toEqual(["added", "newer", "newer", "newer"]);
    // The newest one has been deleted since the page was opened.
    const gone = await newest();
    await send(alex, deletePaybackAction, { id: gone });
    expect(await giveBack(sam, { last: gone })).toEqual(error("errors.paybackNew"));
  });

  it("holds 100 paybacks for a trip", async () => {
    await db.payback.createMany({ data: Array.from({ length: MAX_PAYBACKS }, () => ({ tripId, fromId: sam.id, currency: "JPY", amount: 1 })) });
    expect(await giveBack(sam)).toEqual(error("errors.paybacksFull"));
    expect(await paybacks()).toHaveLength(MAX_PAYBACKS);
  });

  it.each(["Alex", "Sam"])("when %s leaves, nobody owes anything, and a new partner does not either", async (name) => {
    const [leaver, stays] = name === "Alex" ? [alex, sam] : [sam, alex];
    const otherTrip = await db.trip.create({ data: { coupleSpaceId: book, title: "Earlier" } });
    for (const trip of [tripId, otherTrip.id]) {
      await db.budgetItem.createMany({
        data: [alex, sam].flatMap(({ id }) => [
          { tripId: trip, name: "by", category: "food", currency: "JPY", spent: 1000, paidById: id },
          { tripId: trip, name: "for", category: "food", currency: "JPY", spent: 3000, paidForId: id },
        ]),
      });
      await db.payback.createMany({ data: [alex, sam].map(({ id }) => ({ tripId: trip, fromId: id, currency: "JPY", amount: 7 })) });
    }
    const theirs = await db.budgetItem.create({ data: { tripId: strangersTrip, name: "Theirs", category: "food", currency: "JPY", spent: 1, paidById: stranger.id } });
    await db.payback.create({ data: { tripId: strangersTrip, fromId: stranger.id, currency: "JPY", amount: 7 } });

    await leaveBookFor(db, { coupleSpaceId: book, userId: leaver.id }, { alone: false, deleteMyPhotos: false });
    await addPartner(db, book, "New");
    for (const trip of [tripId, otherTrip.id]) {
      const left = (await getBudgetFor(db, book, trip))!;
      expect(left.items.map(({ spent, paidById, paidForId }) => [spent, paidById, paidForId])).toEqual([1000, 3000, 1000, 3000].map((spent) => [spent, null, null]));
      expect([left.paybacks, owedIn(left)]).toEqual([[], null]);
    }
    expect(await db.budgetItem.findUnique({ where: { id: theirs.id } })).toEqual(theirs);
    expect(await db.payback.count()).toBe(1);
    expect(await db.user.count({ where: { id: stays.id } })).toBe(1);
  });

  it("alone in the book, there is nobody to give money back to", async () => {
    await leaveBookFor(db, { coupleSpaceId: book, userId: sam.id }, { alone: false, deleteMyPhotos: false });
    expect(await giveBack(alex, { fromId: alex.id })).toEqual(error("errors.personGone"));
    expect(await paybacks()).toEqual([]);
  });

  it("paybacks go with the trip", async () => {
    await giveBack(sam);
    await deleteTripFor(db, { coupleSpaceId: book, userId: alex.id }, tripId);
    expect(await db.payback.count()).toBe(0);
    expect(await giveBack(sam)).toEqual(error("errors.notFound"));
  });
});
