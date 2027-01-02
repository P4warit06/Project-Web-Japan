// The forms for bookings: where they lead to, what they say when something is missing, and that two people who write
// at the same time lose nothing.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createBookingAction, deleteBookingAction, deleteTicketAction, updateBookingAction } from "@/features/bookings/actions";
import { initialFormState, type FormState } from "@/features/common/types";
import { addPartner, resetDb, seedTwoCouples, testDb } from "./support/db";

/** Whoever is signed in. */
const session = vi.hoisted(() => ({ user: { id: "", coupleSpaceId: "" } }));
vi.mock("@/features/auth/dal", () => ({ requireMember: async () => session.user }));
vi.mock("@/lib/db", async () => ({ db: (await import("./support/db")).testDb() }));
vi.mock("next/cache", () => ({ refresh: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect ${to}`); } }));
vi.mock("next/server", () => ({ after: () => {} }));

const db = testDb();
type Member = { id: string; coupleSpaceId: string };
let [alex, sam, stranger]: Member[] = [];
let trip = "";

beforeEach(async () => {
  await resetDb(db);
  const { a, b } = await seedTwoCouples(db);
  trip = a.trip.id;
  alex = { id: a.user.id, coupleSpaceId: a.space.id };
  sam = { id: (await addPartner(db, a.space.id, "Sam")).id, coupleSpaceId: a.space.id };
  stranger = { id: b.user.id, coupleSpaceId: b.space.id };
});

/** What the form answers, or where it leads to. */
async function send(user: Member, action: (prev: FormState, form: FormData) => Promise<FormState | void>, fields: Record<string, string>) {
  session.user = user;
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return action(initialFormState, form).catch((err: Error) => err.message.replace("redirect ", ""));
}
const remove = (_prev: FormState, form: FormData) => deleteBookingAction(form);
const flight = { kind: "flight", title: "To Osaka", day: "2026-04-01", startsAt: "23:30", endDay: "2026-04-02", endsAt: "07:25", number: "QX7T2M", address: "", note: "" };
const all = () => db.booking.findMany({ select: { id: true, title: true, number: true, note: true } });

describe("a new booking", () => {
  it("leads to itself among the others, and is written once however often it is sent", async () => {
    const fields = { ...flight, tripId: trip, newId: "0b8b8f0e-6f7e-4d54-9f0e-3f2f3a1b2c3d" };
    const first = await send(alex, createBookingAction, fields);
    const again = await send(alex, createBookingAction, fields); // the first answer was lost on the way
    const [booking, ...more] = await all();
    expect([first, again]).toEqual(Array(2).fill(`/trips/${trip}/bookings#${booking.id}`));
    expect(more).toEqual([]);
  });

  it("says what is missing and keeps what was typed", async () => {
    const answer = await send(alex, createBookingAction, { tripId: trip, title: "To Osaka", day: "", number: "QX7T2M" }); // no kind: nothing is tapped
    expect(answer).toMatchObject({ ok: false, fieldErrors: { kind: "errors.required", day: "errors.required" }, values: { title: "To Osaka", number: "QX7T2M" } });
    expect(await send(alex, createBookingAction, { ...flight, tripId: trip, endDay: "" })).toMatchObject({ fieldErrors: { endDay: "errors.endDayMissing" } });
    expect(await all()).toEqual([]);
  });

  it("SECURITY: says that the trip is gone if it is, or if it is somebody else's", async () => {
    expect(await send(stranger, createBookingAction, { ...flight, tripId: trip })).toMatchObject({ ok: false, formError: "errors.notFound", values: { title: "To Osaka" } });
    expect(await all()).toEqual([]);
  });
});

describe("a booking that is there", () => {
  let id = "";
  beforeEach(async () => {
    await send(alex, createBookingAction, { ...flight, tripId: trip });
    [{ id }] = await all();
  });

  it("keeps what the other one has changed in the meantime", async () => {
    const was = JSON.stringify(flight); // both have opened the form at the same time
    const back = `/trips/${trip}/bookings#${id}`;
    expect(await send(sam, updateBookingAction, { ...flight, id, was, note: "Row 31" })).toBe(back);
    expect(await send(alex, updateBookingAction, { ...flight, id, was, number: "NEW123" })).toBe(back);
    expect(await all()).toEqual([{ id, title: "To Osaka", number: "NEW123", note: "Row 31" }]);
  });

  it("leads to the others when it is deleted, with the way back", async () => {
    const to = await send(sam, remove, { id });
    const entry = await db.binEntry.findFirstOrThrow({ select: { id: true } });
    expect(to).toBe(`/trips/${trip}/bookings?binned=${entry.id}`);
    expect(await send(sam, remove, { id })).toBe("/trips"); // it is no longer there, and nobody knows of which trip it was
  });

  it("SECURITY: nobody else can change or delete it, or a picture of it", async () => {
    await db.ticket.create({ data: { id: "ticket", coupleSpaceId: alex.coupleSpaceId, bookingId: id, storageKey: "k", thumbnailKey: "kt", mimeType: "image/webp", sizeBytes: 1, width: 1, height: 1 } });
    expect(await send(stranger, updateBookingAction, { ...flight, id, was: "{}", title: "Mine now" })).toMatchObject({ ok: false, formError: "errors.notFound" });
    expect(await send(stranger, remove, { id })).toBe("/trips");
    expect(await send(stranger, deleteTicketAction, { id: "ticket" })).toEqual({ ok: true }); // as if it had never been there
    expect(await all()).toEqual([{ id, title: "To Osaka", number: "QX7T2M", note: null }]);
    expect(await db.ticket.count()).toBe(1);

    expect(await send(sam, deleteTicketAction, { id: "ticket" })).toEqual({ ok: true });
    expect(await send(alex, deleteTicketAction, { id: "ticket" })).toEqual({ ok: true }); // both at once: gone is gone
    expect(await db.ticket.count()).toBe(0);
  });
});
