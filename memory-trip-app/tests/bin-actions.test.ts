// The forms of the bin: where a deletion leads to, how it comes back from there, and what the page is told.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bringBackAction, deleteForGoodAction, emptyBinAction } from "@/features/bin/actions";
import { BIN_DAYS, type BringBackState } from "@/features/bin/types";
import { withBinned } from "@/features/bin/urls";
import { initialFormState, type FormState } from "@/features/common/types";
import { deleteMediaAction, deletePhotosAction } from "@/features/media/actions";
import { deleteMemoryAction } from "@/features/memories/actions";
import { deleteTripAction } from "@/features/trips/actions";
import { messages } from "@/lib/i18n";
import { binHref } from "@/components/format";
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
let [trip, memory] = ["", ""];

beforeEach(async () => {
  await resetDb(db);
  const { a, b } = await seedTwoCouples(db);
  [trip, memory] = [a.trip.id, a.memory.id];
  alex = { id: a.user.id, coupleSpaceId: a.space.id };
  sam = { id: (await addPartner(db, a.space.id, "Sam")).id, coupleSpaceId: a.space.id };
  stranger = { id: b.user.id, coupleSpaceId: b.space.id };
  await db.mediaAsset.createMany({
    data: ["p1", "p2", "p3"].map((id) => ({ id, coupleSpaceId: a.space.id, tripId: trip, storageKey: id, thumbnailKey: `${id}-t`, mimeType: "image/webp", sizeBytes: 1, width: 1, height: 1 })),
  });
});

const formOf = (fields: Record<string, string | string[]>) => {
  const form = new FormData();
  for (const [name, values] of Object.entries(fields)) for (const value of [values].flat()) form.append(name, value);
  return form;
};
const send = <S extends FormState>(user: Member, action: (prev: S, form: FormData) => Promise<S>, fields: Record<string, string | string[]>) => {
  session.user = user;
  return action(initialFormState as S, formOf(fields));
};
/** Where the form of a deletion leads to. */
async function goTo(user: Member, action: (form: FormData) => Promise<void>, fields: Record<string, string>) {
  session.user = user;
  const to = await action(formOf(fields)).then(() => "", (err: Error) => err.message.replace("redirect ", ""));
  const { pathname, searchParams } = new URL(to, "http://here");
  const entryId = searchParams.get("binned");
  searchParams.delete("binned");
  return { page: `${pathname}${searchParams.size ? `?${searchParams}` : ""}`, entryId };
}
const back = (user: Member, id: string) => send<BringBackState>(user, bringBackAction, { id });

describe("a deletion", () => {
  it("leads to a page that offers the way back, and that way works", async () => {
    const photo = await goTo(alex, deleteMediaAction, { id: "p1" });
    const fromTrip = await goTo(alex, deleteMediaAction, { id: "p2", returnTo: `/gallery?trip=${trip}` });
    const words = await goTo(alex, deleteMemoryAction, { id: memory });
    const all = await goTo(alex, deleteTripAction, { id: trip });
    expect([photo.page, fromTrip.page, words.page, all.page]).toEqual(["/gallery", `/gallery?trip=${trip}`, `/trips/${trip}`, "/trips"]);

    const answers: BringBackState[] = [];
    for (const { entryId } of [all, words, photo]) answers.push(await back(sam, entryId!));
    expect(answers.map(({ ok }) => ok)).toEqual([true, true, true]);
    expect(answers.map((answer) => binHref(answer.back!))).toEqual([`/trips/${trip}`, `/memories/${memory}`, "/gallery/p1"]);
    expect([await db.memoryEntry.count({ where: { id: memory } }), await db.mediaAsset.count({ where: { tripId: trip } })]).toEqual([1, 2]);
  });

  it("offers nothing when there was nothing to delete any more", async () => {
    await goTo(sam, deleteTripAction, { id: trip });
    expect(await goTo(alex, deleteTripAction, { id: trip })).toEqual({ page: "/trips", entryId: null });
    expect(await goTo(alex, deleteMemoryAction, { id: memory })).toEqual({ page: "/trips", entryId: null });
    expect(await goTo(alex, deleteMediaAction, { id: "p1" })).toEqual({ page: "/gallery", entryId: null });
  });

  it("of many photos stays on the page, which learns the way back", async () => {
    const answer = await send(alex, deletePhotosAction, { tripId: trip, photo: ["p1", "p2"], was: JSON.stringify({ p1: null, p2: null }) });
    expect(answer).toEqual({ ok: true, entryId: expect.any(String) });
    const { back: entry } = await back(alex, (answer as { entryId: string }).entryId);
    expect([entry!.photos, binHref(entry!)]).toEqual([2, `/gallery?trip=${trip}`]);
  });
});

describe("on the page of the bin", () => {
  it("says why something does not come back", async () => {
    const photo = (await goTo(alex, deleteMediaAction, { id: "p1" })).entryId!;
    const all = (await goTo(alex, deleteTripAction, { id: trip })).entryId!;
    expect(await back(alex, photo)).toEqual({ ok: false, formError: "errors.binTripFirst" });
    expect(await back(stranger, all)).toEqual({ ok: false, formError: "errors.binGone" });
    expect(await send(alex, deleteForGoodAction, { id: all })).toEqual({ ok: true });
    for (const id of [all, photo]) expect(await back(sam, id)).toEqual({ ok: false, formError: "errors.binGone" });
    expect(await send(sam, deleteForGoodAction, { id: all })).toEqual({ ok: false, formError: "errors.binGone" });
    expect((await back(alex, "../x")).ok).toBe(false);
  });

  it("empties it only up to what the page has shown", async () => {
    await goTo(alex, deleteMediaAction, { id: "p1" });
    const { deletedAt } = await db.binEntry.findFirstOrThrow();
    await goTo(sam, deleteMediaAction, { id: "p2" });
    for (const until of ["", "yesterday", "2026-01-01"]) expect((await send(alex, emptyBinAction, { until })).ok).toBe(false);
    expect(await send(stranger, emptyBinAction, { until: new Date().toISOString() })).toEqual({ ok: true }); // their own, which is empty
    expect(await db.binEntry.count()).toBe(2);
    expect(await send(alex, emptyBinAction, { until: deletedAt.toISOString() })).toEqual({ ok: true });
    expect((await db.binPhoto.findMany()).map(({ id }) => id)).toEqual(["p2"]);
  });
});

it("an address keeps what it has, and never leaves the app", () => {
  expect(withBinned("/gallery", null)).toBe("/gallery");
  expect(withBinned("/gallery?trip=a&binned=old#top", "new")).toBe("/gallery?trip=a&binned=new#top");
  expect(withBinned("//evil.example/x", "a")).toBe("/x?binned=a");
});

it("the words promise as many days as the bin has", () => {
  for (const words of Object.values(messages)) {
    const promises = Object.entries(words).flatMap(([key, text]) => (/^(bin|trips|memories|media|tidy)\./.test(key) ? (text.match(/\d+(?= (days|วัน))/g) ?? []) : []));
    expect(promises.length).toBeGreaterThan(5);
    expect(new Set(promises)).toEqual(new Set([String(BIN_DAYS)]));
  }
});
