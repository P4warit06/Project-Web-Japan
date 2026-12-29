// The packing list, through the same Server Actions the page uses: who may do what, and two people at once.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { initialFormState, type FormState } from "@/features/common/types";
import {
  addPackingItemsAction,
  addStarterListAction,
  deletePackingItemAction,
  setPackedAction,
  updatePackingItemAction,
} from "@/features/packing/actions";
import { addPackingItemsFor, addStarterListFor, getPackingListFor, setPackedFor, updatePackingItemFor } from "@/features/packing/core";
import { splitNames } from "@/features/packing/schema";
import { getPackingList } from "@/features/packing/service";
import { MAX_PACKING_ITEMS, MAX_PACKING_NAME, STARTER_KEYS } from "@/features/packing/types";
import { leaveBookFor } from "@/features/privacy/core";
import { deleteTripFor } from "@/features/trips/core";
import { createPrismaClient } from "@/lib/db-client";
import { messages } from "@/lib/i18n";
import { addPartner, resetDb, seedTwoCouples, testDb } from "./support/db";

/** Whoever is signed in. */
const session = vi.hoisted(() => ({ user: { id: "", coupleSpaceId: "" } }));
vi.mock("@/features/auth/dal", () => ({ requireMember: async () => session.user }));
vi.mock("@/lib/db", async () => ({ db: (await import("./support/db")).testDb() }));
vi.mock("next/cache", () => ({ refresh: () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) })); // no cookie: Thai

const db = testDb();
const second = createPrismaClient(process.env.TEST_DATABASE_URL!); // the other phone
afterAll(() => second.$disconnect());

let tripId: string;
let book: string;
let alex: { id: string; coupleSpaceId: string };
let sam: { id: string; coupleSpaceId: string };
let stranger: { id: string; coupleSpaceId: string };
let strangersTrip: string;

beforeEach(async () => {
  await resetDb(db);
  const { a, b } = await seedTwoCouples(db);
  [tripId, book, strangersTrip] = [a.trip.id, a.space.id, b.trip.id];
  alex = { id: a.user.id, coupleSpaceId: book };
  sam = { id: (await addPartner(db, book, "Sam")).id, coupleSpaceId: book };
  stranger = { id: b.user.id, coupleSpaceId: b.space.id };
  session.user = alex;
});

type Action = (prev: FormState, form: FormData) => Promise<FormState>;
/** Sends a form as this person. */
async function send(user: typeof alex, action: Action, fields: Record<string, string>) {
  session.user = user;
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return action(initialFormState, form);
}
const add = (user: typeof alex, names: string, carrierId = "") => send(user, addPackingItemsAction, { tripId, names, carrierId });
const lines = () => db.packingItem.findMany({ where: { tripId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
const written = async () => (await lines()).map(({ name, carrierId, packed }) => ({ name, carrierId, packed }));
const fill = (count: number) => db.packingItem.createMany({ data: Array.from({ length: count }, (_, i) => ({ tripId, name: `n${i}` })) });

describe("writing things down", () => {
  it("adds one thing, or several with commas between them, in the order they were typed", async () => {
    expect(await add(alex, "  Passport ")).toEqual({ ok: true });
    expect(await add(sam, "ถุงเท้า, แปรงสีฟัน,, ยา ，カメラ、傘\nหมวก")).toEqual({ ok: true });
    expect((await lines()).map((line) => line.name)).toEqual(["Passport", "ถุงเท้า", "แปรงสีฟัน", "ยา", "カメラ", "傘", "หมวก"]);
    expect(splitNames(" , \n ")).toEqual([]);
  });

  it("takes 80 characters and not one more, and says so", async () => {
    expect(await add(alex, "x".repeat(MAX_PACKING_NAME))).toEqual({ ok: true });
    expect(await add(alex, `ok, ${"x".repeat(MAX_PACKING_NAME + 1)}`)).toMatchObject({ ok: false, fieldErrors: { names: "errors.tooLong" } });
    expect(await add(alex, " , ")).toMatchObject({ ok: false, fieldErrors: { names: "errors.required" } });
    expect(await lines()).toHaveLength(1);
  });

  it("knows who takes it: both, or one of the two people of this book", async () => {
    await add(alex, "Tickets");
    await add(alex, "Camera", sam.id);
    await add(sam, "Umbrella", alex.id);
    expect((await written()).map((line) => line.carrierId)).toEqual([null, sam.id, alex.id]);
    expect((await getPackingListFor(db, book, tripId))?.people).toEqual([{ id: alex.id, name: "User A" }, { id: sam.id, name: "Sam" }]);
  });

  it("refuses somebody from another book, or nobody at all, as the one who takes it", async () => {
    await add(alex, "Camera");
    const [{ id }] = await lines();
    for (const nobody of [stranger.id, "nobody"]) {
      expect(await add(alex, "Tent", nobody)).toEqual({ ok: false, formError: "errors.personGone" });
      expect(await send(alex, updatePackingItemAction, { id, name: "Tent", carrierId: nobody })).toEqual({ ok: false, formError: "errors.personGone" });
    }
    expect(await written()).toEqual([{ name: "Camera", carrierId: null, packed: false }]);
  });
});

describe("at most 200 lines", () => {
  it("adds all or nothing", async () => {
    await fill(MAX_PACKING_ITEMS - 2);
    expect(await add(alex, "a, b, c")).toEqual({ ok: false, formError: "errors.packingFull" });
    expect(await lines()).toHaveLength(MAX_PACKING_ITEMS - 2);
    expect(await add(alex, "a, b")).toEqual({ ok: true });
    expect(await add(alex, "c")).toEqual({ ok: false, formError: "errors.packingFull" });
  });

  it("holds when both add at the same moment", async () => {
    await fill(MAX_PACKING_ITEMS - 3);
    const one = (client: typeof db, name: string) => addPackingItemsFor(client, book, { tripId, names: [name], carrierId: null });
    const results = await Promise.all(["a", "b", "c", "d", "e", "f"].map((name, i) => one(i % 2 ? second : db, name)));
    expect(results.sort()).toEqual(["added", "added", "added", "full", "full", "full"]);
    expect(await lines()).toHaveLength(MAX_PACKING_ITEMS);
  });
});

describe("ticking off", () => {
  it("says what it should become, so a second tap that means the same changes nothing", async () => {
    await add(alex, "Passport");
    const [{ id }] = await lines();
    for (const [user, packed] of [[alex, "true"], [sam, "true"], [sam, "false"]] as const) {
      expect(await send(user, setPackedAction, { id, packed })).toEqual({ ok: true });
      expect((await lines())[0].packed).toBe(packed === "true");
    }
    expect((await send(alex, setPackedAction, { id, packed: "toggle" })).ok).toBe(false);
  });

  it("loses nothing when both tick different things at the same moment", async () => {
    await fill(40);
    const all = await lines();
    await Promise.all(all.map((line, i) => setPackedFor(i % 2 ? second : db, book, line.id, true)));
    expect((await lines()).every((line) => line.packed)).toBe(true);
  });

  it("stays ticked when the other person changes the name meanwhile", async () => {
    await add(alex, "Pasport");
    const [{ id }] = await lines();
    await Promise.all([setPackedFor(db, book, id, true), updatePackingItemFor(second, book, id, { name: "Passport", carrierId: sam.id })]);
    expect(await written()).toEqual([{ name: "Passport", carrierId: sam.id, packed: true }]);
  });
});

describe("changing and deleting", () => {
  it("both people can do both", async () => {
    await add(alex, "Camera, Tent");
    const [camera, tent] = await lines();
    expect(await send(sam, updatePackingItemAction, { id: camera.id, name: " Old camera ", carrierId: sam.id })).toEqual({ ok: true });
    expect(await send(sam, deletePackingItemAction, { id: tent.id })).toEqual({ ok: true });
    expect(await send(alex, deletePackingItemAction, { id: tent.id })).toEqual({ ok: true }); // it is gone, as wanted
    expect(await written()).toEqual([{ name: "Old camera", carrierId: sam.id, packed: false }]);
  });

  it("says so when the line or the trip is gone", async () => {
    await add(alex, "Tent");
    const [{ id }] = await lines();
    await send(sam, deletePackingItemAction, { id });
    const gone = { ok: false, formError: "errors.notFound" };
    expect(await send(alex, setPackedAction, { id, packed: "true" })).toEqual(gone);
    expect(await send(alex, updatePackingItemAction, { id, name: "Tent", carrierId: "" })).toEqual(gone);
    await deleteTripFor(db, { coupleSpaceId: book, userId: alex.id }, tripId);
    expect(await add(alex, "Tent")).toEqual(gone);
    expect(await send(alex, addStarterListAction, { tripId })).toEqual(gone);
  });
});

describe("the list to begin with", () => {
  it("is written in the language of whoever taps, and belongs to both", async () => {
    expect(await send(sam, addStarterListAction, { tripId })).toEqual({ ok: true });
    expect(await written()).toEqual(
      STARTER_KEYS.map((key) => ({ name: messages.th[`packing.starter.${key}`], carrierId: null, packed: false })),
    );
  });

  it("is short, and its names fit in a line", () => {
    expect(STARTER_KEYS.length).toBeLessThanOrEqual(12);
    for (const words of Object.values(messages)) {
      const names = STARTER_KEYS.map((key) => words[`packing.starter.${key}`]);
      expect(Math.max(...names.map((name) => name.length))).toBeLessThanOrEqual(MAX_PACKING_NAME);
      expect(new Set(names).size).toBe(names.length);
    }
  });

  it("only fills an empty list, also when both tap at the same moment", async () => {
    const results = await Promise.all([db, second, db, second].map((client) => addStarterListFor(client, book, tripId, ["a", "b"])));
    expect(results.sort()).toEqual(["added", "notEmpty", "notEmpty", "notEmpty"]);
    expect(await lines()).toHaveLength(2);
    expect(await send(alex, addStarterListAction, { tripId })).toEqual({ ok: true }); // nothing to complain about
    expect(await lines()).toHaveLength(2);
  });
});

describe("SECURITY: the list of another couple", () => {
  it("cannot be read, and its trip is 'not found'", async () => {
    await add(alex, "Passport");
    session.user = stranger;
    expect(await getPackingList(tripId)).toBeNull();
    session.user = sam;
    expect((await getPackingList(tripId))?.items).toMatchObject([{ name: "Passport" }]);
  });

  it("cannot be added to, changed, ticked off or deleted", async () => {
    await add(alex, "Passport");
    const before = await lines();
    const [{ id }] = before;
    const notFound = { ok: false, formError: "errors.notFound" };
    expect(await add(stranger, "Hacked")).toEqual(notFound);
    expect(await send(stranger, addStarterListAction, { tripId })).toEqual(notFound);
    expect(await send(stranger, setPackedAction, { id, packed: "true" })).toEqual(notFound);
    expect(await send(stranger, updatePackingItemAction, { id, name: "Hacked", carrierId: "" })).toEqual(notFound);
    await send(stranger, deletePackingItemAction, { id }); // says "gone", which is all a stranger learns
    expect(await lines()).toEqual(before);
  });

  it("no strange ids get past the forms", async () => {
    for (const id of ["../x", "", "x".repeat(65)]) {
      expect((await send(alex, setPackedAction, { id, packed: "true" })).ok).toBe(false);
      expect((await send(alex, addPackingItemsAction, { tripId: id, names: "a" })).ok).toBe(false);
    }
  });
});

describe("what happens to the list", () => {
  it("when one person leaves the book: all lines stay, and theirs belong to both", async () => {
    await add(alex, "Tickets");
    await add(alex, "Camera", sam.id);
    await add(alex, "Umbrella", alex.id);
    await leaveBookFor(db, { coupleSpaceId: book, userId: sam.id }, { alone: false, deleteMyPhotos: true });
    const list = await getPackingListFor(db, book, tripId);
    expect(list?.items.map((item) => [item.name, item.carrierId])).toEqual([["Tickets", null], ["Camera", null], ["Umbrella", alex.id]]);
    expect(list?.people).toEqual([{ id: alex.id, name: "User A" }]);
    expect(await add(alex, "Tent", sam.id)).toEqual({ ok: false, formError: "errors.personGone" }); // from an old page
  });

  it("when the trip is deleted: it goes with it, and no other list does", async () => {
    await add(alex, "Passport");
    await db.packingItem.create({ data: { tripId: strangersTrip, name: "Theirs" } });
    await deleteTripFor(db, { coupleSpaceId: book, userId: sam.id }, tripId);
    expect((await db.packingItem.findMany()).map((item) => item.name)).toEqual(["Theirs"]);
  });
});
