// The wish list: who may change what, and how a wish becomes a place of a trip exactly once.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getTripBookFor } from "@/features/book/core";
import { initialFormState, type FormState } from "@/features/common/types";
import { readTripToSaveFor } from "@/features/offline/core";
import { createPlanItemFor, getPlanFor, updatePlanItemFor } from "@/features/plan/core";
import type { PlanItemInput } from "@/features/plan/types";
import { getTripFor } from "@/features/trips/core";
import {
  createWishAction,
  deleteWishAction,
  setWishHeartAction,
  takeWishAction,
  updateWishAction,
} from "@/features/wishes/actions";
import { countWishesFor, createWishFor, deleteWishFor, getWishFor, listWishesFor, listWishNamesFor, setWishHeartFor, takeWishFor, updateWishFor } from "@/features/wishes/core";
import { sharedFirst } from "@/features/wishes/order";
import { MAX_WISHES } from "@/features/wishes/types";
import { createPrismaClient } from "@/lib/db-client";
import { createT, messages } from "@/lib/i18n";
import { whoWants } from "@/components/format";
import { addPartner, resetDb, seedTwoCouples, testDb } from "./support/db";

/** Whoever is signed in. */
const session = vi.hoisted(() => ({ user: { id: "", coupleSpaceId: "" } }));
vi.mock("@/features/auth/dal", () => ({ requireMember: async () => session.user }));
vi.mock("@/lib/db", async () => ({ db: (await import("./support/db")).testDb() }));
vi.mock("next/cache", () => ({ refresh: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect ${to}`); } }));

const db = testDb();
const second = createPrismaClient(process.env.TEST_DATABASE_URL!); // the other phone
afterAll(() => second.$disconnect());

type Member = { id: string; coupleSpaceId: string };
let [alex, sam, stranger]: Member[] = [];
let [tripId, strangersTrip] = ["", ""];
let book: string;

beforeEach(async () => {
  await resetDb(db);
  const { a, b } = await seedTwoCouples(db);
  [tripId, strangersTrip, book] = [a.trip.id, b.trip.id, a.space.id];
  alex = { id: a.user.id, coupleSpaceId: book };
  sam = { id: (await addPartner(db, book, "Sam")).id, coupleSpaceId: book };
  stranger = { id: b.user.id, coupleSpaceId: b.space.id };
});

type Fields = Record<string, string>;
const LIST = "redirect /places/wishes";

/** Sends a form as this person. What comes back is the answer, or where it leads to. */
async function send(user: Member, action: (prev: FormState, form: FormData) => Promise<FormState>, fields: Fields): Promise<FormState | string> {
  session.user = user;
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return action(initialFormState, form).catch((err: Error) => {
    if (err.message.startsWith("redirect ")) return err.message;
    throw err;
  });
}
const remove = (user: Member, id: string) => send(user, async (_prev, form) => deleteWishAction(form) as never, { id });

const museum = { name: "Teshima Art Museum", address: "Teshima, Kagawa", note: "Book before", latitude: 34.4889, longitude: 134.0919 };
const plain = { name: "Ramen", address: null, note: null, latitude: null, longitude: null };
const actor = ({ id, coupleSpaceId }: Member) => ({ coupleSpaceId, userId: id });
/** Writes a wish down and gives its id. */
async function wish(user: Member = alex, input: typeof museum | typeof plain = museum): Promise<string> {
  const id = crypto.randomUUID();
  expect(await createWishFor(db, actor(user), input, id)).toBeNull();
  return id;
}
const list = (user: Member = alex) => listWishesFor(db, user.coupleSpaceId);
const hearts = async (id: string) => (await getWishFor(db, book, id))?.hearts.map((person) => person.name).sort();
const places = () => db.place.findMany({ where: { trip: { coupleSpaceId: book }, name: { not: "Place A" } } });
const error = (formError: string) => ({ ok: false, formError });

describe("writing a wish down", () => {
  it("needs only a name, says who it was, and has their heart from the start", async () => {
    expect(await send(alex, createWishAction, { name: "  Ramen ", address: "", note: " ", latitude: "", longitude: "" })).toBe(LIST);
    expect(await list()).toEqual([
      { id: expect.any(String), ...plain, addedBy: { id: alex.id, name: "User A" }, hearts: [{ id: alex.id, name: "User A" }] },
    ]);
  });

  it("uses the same rules as the form for places", async () => {
    const wrong = async (fields: Fields) => ((await send(alex, createWishAction, { name: "x", ...fields })) as FormState).fieldErrors;
    expect(await wrong({ name: " " })).toEqual({ name: "errors.required" });
    expect(await wrong({ name: "x".repeat(121), address: "x".repeat(301), note: "x".repeat(2001) })).toEqual({
      name: "errors.tooLong", address: "errors.tooLong", note: "errors.tooLong",
    });
    expect(await wrong({ latitude: "34.5" })).toEqual({ longitude: "errors.required" });
    expect(await wrong({ latitude: "91", longitude: "10" })).toEqual({ latitude: "errors.invalid" });
    expect(await list()).toEqual([]);
  });

  it("ends at the limit, also when both add at the same moment, and then there is room again", async () => {
    await db.wish.createMany({ data: Array.from({ length: MAX_WISHES - 1 }, (_, i) => ({ coupleSpaceId: book, name: `${i}` })) });
    const results = await Promise.all([db, second, db, second].map((client) => createWishFor(client, actor(alex), plain)));
    expect(results.sort()).toEqual([null, "wishes.full", "wishes.full", "wishes.full"].sort());
    expect([await countWishesFor(db, book), (await list()).length]).toEqual([MAX_WISHES, MAX_WISHES]);
    for (const texts of Object.values(messages)) expect(texts["wishes.full"]).toContain(String(MAX_WISHES));
    expect(await send(sam, createWishAction, { name: "One more" })).toMatchObject({ formError: "wishes.full", values: { name: "One more" } });

    // The last one that fits, sent again because its answer got lost.
    const [last] = await list();
    expect(await createWishFor(db, actor(alex), plain, last.id)).toBeNull();

    const [first, another] = await list();
    await deleteWishFor(db, book, first.id);
    expect(await createWishFor(db, actor(alex), plain)).toBeNull();
    expect(await takeWishFor(db, book, another.id, tripId)).toBeNull();
    expect(await createWishFor(db, actor(alex), plain)).toBeNull();
  });

  it("a lost answer does not write it down twice", async () => {
    const again = { name: "Ramen", newId: crypto.randomUUID() };
    expect([await send(alex, createWishAction, again), await send(alex, createWishAction, again)]).toEqual([LIST, LIST]);
    expect(await list()).toHaveLength(1);
    await send(alex, setWishHeartAction, { id: again.newId, on: "false" });
    await send(alex, createWishAction, again);
    expect(await hearts(again.newId)).toEqual([]); // sent again, it changes nothing any more
  });

  it("a lost answer does not bring it back after the other one has taken it into a trip", async () => {
    const again = { name: "Ramen", newId: crypto.randomUUID() };
    await send(alex, createWishAction, again);
    expect(await send(sam, takeWishAction, { id: again.newId, tripId })).toEqual({ ok: true });
    expect(await send(alex, createWishAction, again)).toBe(LIST);
    expect([await list(), (await places()).length]).toEqual([[], 1]);
  });
});

describe("hearts", () => {
  it("what both want stands on top, then comes the newest", async () => {
    const [first, , third] = [await wish(alex, { ...plain, name: "1" }), await wish(sam, { ...plain, name: "2" }), await wish(alex, { ...plain, name: "3" })];
    const names = async () => (await list()).map(({ name }) => name);
    expect(await names()).toEqual(["3", "2", "1"]);
    expect(await send(sam, setWishHeartAction, { id: first, on: "true" })).toEqual({ ok: true });
    expect(await names()).toEqual(["1", "3", "2"]);
    await send(sam, setWishHeartAction, { id: third, on: "true" });
    expect(await names()).toEqual(["3", "1", "2"]);
    await send(alex, setWishHeartAction, { id: third, on: "false" });
    expect(await names()).toEqual(["1", "3", "2"]);
    expect(sharedFirst([])).toEqual([]);
  });

  it("is a switch and no toggle: tapping twice, or both at once, leaves it as it should be", async () => {
    const id = await wish();
    const set = (client: typeof db, user: Member, on: boolean) => setWishHeartFor(client, actor(user), id, on);
    await Promise.all([set(db, sam, true), set(second, sam, true), set(db, alex, true), set(second, sam, true)]);
    expect(await hearts(id)).toEqual(["Sam", "User A"]);
    await Promise.all([set(db, sam, false), set(second, sam, false), set(second, alex, true)]);
    expect(await hearts(id)).toEqual(["User A"]);
    expect(await send(alex, setWishHeartAction, { id, on: "maybe" })).toMatchObject({ ok: false });
  });

  it("SECURITY: nobody can give or take a heart for somebody else", async () => {
    const id = await wish(alex);
    await send(sam, setWishHeartAction, { id, on: "false", userId: alex.id });
    expect(await hearts(id)).toEqual(["User A"]);
    await send(sam, setWishHeartAction, { id, on: "true", userId: alex.id });
    expect(await hearts(id)).toEqual(["Sam", "User A"]);
  });
});

describe("what the list says about a wish", () => {
  const [me, other] = [{ id: "a", name: "Alex" }, { id: "s", name: "Sam" }];
  const t = createT("en");

  it.each([
    // added by, whose hearts, and is mine on?
    [me, [me], true, ""],
    [me, [], false, ""],
    [me, [other], false, "Sam wants to go."],
    [me, [me, other], true, "You both want to go."],
    [other, [], false, "Added by Sam."],
    [other, [other], false, "Added by Sam, who wants to go."],
    [other, [me], true, "Added by Sam."],
    [other, [other, me], true, "Added by Sam. You both want to go."],
    [null, [other], false, "Sam wants to go."], // whoever wrote it has left, and somebody new has joined
    [null, [me], true, ""],
    // Tapped just now: the sentence is right before the answer has come.
    [other, [other], true, "Added by Sam. You both want to go."],
    [me, [me, other], false, "Sam wants to go."],
  ])("%o %o %s", (addedBy, hearts, wants, says) => {
    expect(whoWants(t, { addedBy, hearts }, { id: me.id, wants })).toBe(says);
  });

  it("is a sentence in Thai too", () => {
    expect(whoWants(createT("th"), { addedBy: other, hearts: [other, me] }, { id: me.id, wants: true })).toBe("Sam เพิ่มไว้ อยากไปกันทั้งคู่");
  });
});

describe("changing and deleting", () => {
  it("both can do it, whoever wrote it down", async () => {
    const id = await wish(alex);
    expect(await send(sam, updateWishAction, { id, name: "Benesse House", address: "", note: "", latitude: "", longitude: "" })).toBe(LIST);
    expect(await getWishFor(db, book, id)).toMatchObject({ ...plain, name: "Benesse House", addedBy: { name: "User A" } });
    expect(await remove(sam, id)).toBe(LIST);
    expect(await remove(alex, id)).toBe(LIST); // both tapped: it is gone
    expect([await list(), await db.wishHeart.count()]).toEqual([[], 0]);
  });

  it("two people change the same wish at once, and nothing is lost", async () => {
    const id = await wish(alex);
    const was = { name: museum.name, address: museum.address, note: museum.note, latitude: "34.4889", longitude: "134.0919" };
    await Promise.all([
      send(alex, updateWishAction, { id, ...was, note: "Closed on Tuesdays", was: JSON.stringify(was) }),
      send(sam, updateWishAction, { id, ...was, longitude: "134.1", was: JSON.stringify(was) }),
    ]);
    expect(await getWishFor(db, book, id)).toMatchObject({ ...museum, note: "Closed on Tuesdays", longitude: 134.1 });
  });

  it("says so when the other one has taken it or deleted it meanwhile, and keeps what was typed", async () => {
    const id = await wish(alex);
    await deleteWishFor(db, book, id);
    expect(await send(alex, updateWishAction, { id, name: "Typed" })).toMatchObject({ formError: "wishes.gone", values: { name: "Typed" } });
    expect(await send(alex, setWishHeartAction, { id, on: "true" })).toEqual(error("wishes.gone"));
    expect(await send(alex, takeWishAction, { id, tripId })).toMatchObject(error("wishes.gone"));
    expect(await places()).toEqual([]);
  });
});

describe("taking a wish into a trip", () => {
  it("makes it a place there, with everything that was written, and takes it off the list", async () => {
    const id = await wish(alex);
    await wish(sam, plain);
    expect(await send(sam, takeWishAction, { id, tripId })).toEqual({ ok: true });
    expect((await getTripFor(db, book, tripId))?.places.at(-1)).toEqual({ id, tripId, ...museum }); // the last one of the trip
    expect((await list()).map(({ name }) => name)).toEqual(["Ramen"]);
    expect(await db.wishHeart.count()).toBe(1); // the one of the other wish
  });

  it("the saved trip and the trip book show the new place", async () => {
    const id = await wish(alex);
    await takeWishFor(db, book, id, tripId);
    expect((await readTripToSaveFor(db, book, tripId))?.trip.places.map((place) => place.name)).toContain(museum.name);
    expect(JSON.stringify(await getTripBookFor(db, actor(alex), tripId))).toContain(museum.name);
  });

  it("a double tap, or both tapping at once, makes one place and not two", async () => {
    for (let round = 0; round < 12; round++) {
      const id = await wish(alex, { ...plain, name: `round ${round}` });
      const results = await Promise.all([db, second, db, second].map((client) => takeWishFor(client, book, id, tripId)));
      expect(results).toEqual([null, null, null, null]);
    }
    expect([(await places()).length, await countWishesFor(db, book)]).toEqual([12, 0]);
  });

  it("into two trips at once: it goes into one of them, and the other person is told", async () => {
    const other = await db.trip.create({ data: { coupleSpaceId: book, title: "Other" } });
    for (let round = 0; round < 12; round++) {
      const id = await wish(alex, { ...plain, name: `round ${round}` });
      const results = await Promise.all([takeWishFor(db, book, id, tripId), takeWishFor(second, book, id, other.id)]);
      const { tripId: where } = await db.place.findUniqueOrThrow({ where: { id } });
      expect(results).toEqual(where === tripId ? [null, "wishes.gone"] : ["wishes.gone", null]);
    }
    expect((await places()).length).toBe(12);
  });

  it("while the other one deletes, changes or likes it: it is never there twice and never half", async () => {
    for (let round = 0; round < 12; round++) {
      const id = await wish(alex);
      const others = [
        () => deleteWishFor(second, book, id),
        () => updateWishFor(second, book, id, { ...museum, note: "changed" }),
        () => setWishHeartFor(second, actor(sam), id, true),
      ];
      const [taken] = await Promise.all([takeWishFor(db, book, id, tripId), others[round % 3]()]);
      const place = await db.place.findUnique({ where: { id } });
      expect(Boolean(place)).toBe(taken === null);
      if (round % 3 !== 0) expect(taken).toBeNull();
      expect(await countWishesFor(db, book)).toBe(0);
    }
  });

  it("needs a trip of this book that is still there", async () => {
    const id = await wish(alex);
    for (const nowhere of [strangersTrip, "nothing"]) {
      expect(await send(alex, takeWishAction, { id, tripId: nowhere })).toMatchObject(error("wishes.noTrip"));
    }
    expect(await send(alex, takeWishAction, { id, tripId: "" })).toMatchObject({ fieldErrors: { tripId: "errors.required" } });
    expect([await hearts(id), await places()]).toEqual([["User A"], []]);
  });
});

it("SECURITY: another couple cannot read, change, like, take or delete a wish, and learns nothing but that it is not there", async () => {
  const id = await wish(alex);
  const before = await getWishFor(db, book, id);
  expect([await list(stranger), await getWishFor(db, stranger.coupleSpaceId, id), await listWishNamesFor(db, stranger.coupleSpaceId), await countWishesFor(db, stranger.coupleSpaceId)]).toEqual([[], null, [], 0]);
  const gone = error("wishes.gone");
  expect(await send(stranger, updateWishAction, { id, name: "Mine" })).toMatchObject(gone);
  expect(await send(stranger, setWishHeartAction, { id, on: "true" })).toEqual(gone);
  expect(await send(stranger, takeWishAction, { id, tripId: strangersTrip })).toMatchObject(gone);
  expect(await send(stranger, takeWishAction, { id, tripId })).toMatchObject(error("wishes.noTrip"));
  await remove(stranger, id);
  expect(await getWishFor(db, book, id)).toEqual(before);
  expect(await db.place.count({ where: { tripId: strangersTrip } })).toBe(1); // the one they had before
});

describe("a line of the plan can name a wish", () => {
  const line = (more: Partial<PlanItemInput>): PlanItemInput => ({ title: "Art", note: null, day: null, startsAt: null, placeId: null, ...more });
  const plan = async () => (await getPlanFor(db, book, tripId))!;

  it("which then is a place of this trip, and no longer on the list", async () => {
    const [id, other] = [await wish(alex), await wish(sam, plain)];
    const newId = crypto.randomUUID();
    for (let times = 0; times < 2; times++) {
      expect(await createPlanItemFor(db, book, tripId, line({ placeId: id }), newId)).toBeNull(); // the answer got lost once
    }
    expect(await plan()).toMatchObject({ items: [{ id: newId, place: { id, name: museum.name, latitude: museum.latitude } }], places: [{ name: "Place A" }, { id, tripId, ...museum }] });
    expect(await listWishNamesFor(db, book)).toEqual([{ id: other, name: "Ramen" }]);

    expect(await updatePlanItemFor(db, book, newId, line({ placeId: other }))).toBeNull();
    expect((await plan()).items).toMatchObject([{ place: { id: other, name: "Ramen" } }]);
    expect(await countWishesFor(db, book)).toBe(0);
  });

  it("but not one of another book, one that is in another trip already, or on a day the trip does not have", async () => {
    const theirs = crypto.randomUUID();
    await createWishFor(db, actor(stranger), plain, theirs);
    const elsewhere = await wish(alex);
    const other = await db.trip.create({ data: { coupleSpaceId: book, title: "Other" } });
    await takeWishFor(db, book, elsewhere, other.id);
    for (const placeId of [theirs, elsewhere, "nothing"]) {
      expect(await createPlanItemFor(db, book, tripId, line({ placeId }))).toBe("plan.noSuchPlace");
    }
    const mine = await wish(alex, plain);
    expect(await createPlanItemFor(db, book, tripId, line({ placeId: mine, day: "2027-04-03" }))).toBe("plan.noSuchDay");
    expect([await countWishesFor(db, book), await countWishesFor(db, stranger.coupleSpaceId)]).toEqual([1, 1]);
    expect((await plan()).items).toEqual([]);
  });

  it("the names to choose from are in the order of the alphabet", async () => {
    await db.wish.createMany({ data: ["Uji", "Nara", "Arita"].map((name, i) => ({ id: `w${i}`, coupleSpaceId: book, name })) });
    expect((await listWishNamesFor(db, book)).map(({ name }) => name)).toEqual(["Arita", "Nara", "Uji"]);
  });
});
