// Two sides of a memory: who wrote it, what the other one adds, and that nobody can write as somebody else.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { allowMemoryFor, memoryNotesFor } from "@/features/ai-memory/core";
import type { Actor } from "@/features/audit/core";
import { getTripBookFor } from "@/features/book/core";
import { initialFormState, type FormState } from "@/features/common/types";
import { createMemoryAction, saveSideAction, setHeartAction, updateMemoryAction } from "@/features/memories/actions";
import { changeSideFor, createMemoryFor, deleteMemoryFor, getMemoryFor, updateMemoryFor } from "@/features/memories/core";
import { MAX_SIDE_LENGTH } from "@/features/memories/types";
import { leaveBookFor } from "@/features/privacy/core";
import { readBookFor } from "@/features/privacy/export-data";
import { dataJson, memoriesText } from "@/features/privacy/export-texts";
import { searchFor } from "@/features/search/core";
import { readSearch } from "@/features/search/schema";
import { createT } from "@/lib/i18n";
import { addPartner, resetDb, seedTwoCouples, testDb } from "./support/db";

const session = vi.hoisted(() => ({ user: { id: "", coupleSpaceId: "" } }));
vi.mock("@/features/auth/dal", () => ({ requireMember: async () => session.user }));
vi.mock("@/lib/db", async () => ({ db: (await import("./support/db")).testDb() }));
vi.mock("next/cache", () => ({ refresh: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect ${to}`); } }));

const db = testDb();
let alex: Actor;
let sam: Actor;
let stranger: Actor;
let tripId: string;
let old: string; // written before the app kept who wrote it
let id: string; // written by Alex

const input = { title: "Rain", content: "We got wet.", happenedAt: new Date("2026-04-02T09:00:00Z"), mood: null, tags: [] };
const read = async (memoryId = id) => (await getMemoryFor(db, alex.coupleSpaceId, memoryId))!;
const say = (who: Actor, content: string | null, memoryId = id) => changeSideFor(db, who, memoryId, { content });
const love = (who: Actor, heart: boolean, memoryId = id) => changeSideFor(db, who, memoryId, { heart });

beforeEach(async () => {
  await resetDb(db);
  const { a, b } = await seedTwoCouples(db);
  await db.user.update({ where: { id: a.user.id }, data: { displayName: "Alex" } });
  alex = { coupleSpaceId: a.space.id, userId: a.user.id };
  sam = { coupleSpaceId: a.space.id, userId: (await addPartner(db, a.space.id, "Sam")).id };
  stranger = { coupleSpaceId: b.space.id, userId: b.user.id };
  [tripId, old] = [a.trip.id, a.memory.id];
  id = (await createMemoryFor(db, alex, tripId, input))!;
});

describe("who wrote it", () => {
  it("is kept, also when the other one corrects a word; older memories have no name", async () => {
    await updateMemoryFor(db, sam.coupleSpaceId, id, { ...input, title: "Heavy rain" });
    expect(await read()).toMatchObject({ title: "Heavy rain", author: { id: alex.userId, name: "Alex" }, sides: [] });
    expect((await read(old)).author).toBeNull();
  });

  it("SECURITY: is the person who is signed in, whatever the form says", async () => {
    session.user = { id: sam.userId, coupleSpaceId: sam.coupleSpaceId };
    const form = new FormData();
    const fields = { tripId, title: "Forged", content: "x", happenedAt: "2026-04-02T09:00", authorId: alex.userId, author: alex.userId, userId: alex.userId };
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    await expect(createMemoryAction(initialFormState, form)).rejects.toThrow(`redirect /trips/${tripId}`);
    const forged = await db.memoryEntry.findFirstOrThrow({ where: { title: "Forged" } });
    expect(forged.authorId).toBe(sam.userId);
    form.set("id", forged.id);
    form.set("title", "Changed");
    await expect(updateMemoryAction(initialFormState, form)).rejects.toThrow("redirect");
    expect(await db.memoryEntry.findUniqueOrThrow({ where: { id: forged.id } })).toMatchObject({ title: "Changed", authorId: sam.userId });
  });
});

describe("the other side", () => {
  it("holds a heart, words, or both, and goes when it is empty", async () => {
    expect(await love(sam, true)).toBe(true);
    expect(await say(sam, "I loved the rain.")).toBe(true);
    expect((await read()).sides).toEqual([{ userId: sam.userId, name: "Sam", heart: true, content: "I loved the rain." }]);
    await love(sam, false);
    expect((await read()).sides).toMatchObject([{ heart: false, content: "I loved the rain." }]);
    await say(sam, null);
    expect(await db.memorySide.count()).toBe(0);
    await love(sam, false); // a second tap on an old page
    expect(await db.memorySide.count()).toBe(0);
  });

  it("is not for the one who wrote the memory; if nobody knows who that was, both can add one", async () => {
    expect(await love(alex, true)).toBe(false);
    expect(await say(alex, "And another thing")).toBe(false);
    expect([await say(alex, "mine", old), await love(sam, true, old)]).toEqual([true, true]);
    expect((await read(old)).sides.map((side) => [side.name, side.heart, side.content]).sort()).toEqual([["Alex", false, "mine"], ["Sam", true, null]]);
  });

  it("SECURITY: only changes one's own, and nothing in another book", async () => {
    await say(alex, "Alex's words", old);
    await say(sam, "Sam's words", old);
    await say(sam, null, old);
    expect((await read(old)).sides).toMatchObject([{ userId: alex.userId, content: "Alex's words" }]);
    expect([await say(stranger, "hello"), await love(stranger, true)]).toEqual([false, false]);
    expect(await say({ ...sam, coupleSpaceId: stranger.coupleSpaceId }, "hello")).toBe(false);
    expect(await db.memorySide.count()).toBe(1);
  });

  it("two taps at once end as one row", async () => {
    await Promise.all([love(sam, true), say(sam, "words"), love(sam, true)]);
    expect((await read()).sides).toMatchObject([{ heart: true, content: "words" }]);
  });

  it("goes with the memory", async () => {
    await say(sam, "words");
    await deleteMemoryFor(db, alex, id);
    expect(await db.memorySide.count()).toBe(0);
  });
});

describe("the forms", () => {
  const send = async (action: typeof saveSideAction, fields: Record<string, string>): Promise<FormState> => {
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    return action(initialFormState, form);
  };
  beforeEach(() => void (session.user = { id: sam.userId, coupleSpaceId: sam.coupleSpaceId }));

  it("save, tidy up, and take away", async () => {
    expect(await send(saveSideAction, { id, content: "  Wet \u200bshoes  ", userId: alex.userId })).toEqual({ ok: true });
    expect(await send(setHeartAction, { id, on: "true" })).toEqual({ ok: true });
    expect((await read()).sides).toEqual([{ userId: sam.userId, name: "Sam", heart: true, content: "Wet shoes" }]);
    await send(saveSideAction, { id, content: "   " });
    await send(setHeartAction, { id, on: "false" });
    expect((await read()).sides).toEqual([]);
  });

  it("refuse what is wrong", async () => {
    expect((await send(saveSideAction, { id, content: "x".repeat(MAX_SIDE_LENGTH + 1) })).ok).toBe(false);
    expect((await send(setHeartAction, { id, on: "maybe" })).ok).toBe(false);
    expect((await send(saveSideAction, { id: "gone", content: "x" })).formError).toBe("errors.notFound");
    session.user = { id: alex.userId, coupleSpaceId: alex.coupleSpaceId };
    expect((await send(setHeartAction, { id, on: "true" })).formError).toBe("errors.notFound"); // Alex wrote it
    expect(await db.memorySide.count()).toBe(0);
  });
});

describe("where it is seen", () => {
  const found = async (query: string) => (await searchFor(db, alex.coupleSpaceId, readSearch({ q: query }))).memories.items;

  it("search finds words in it, and shows them only if the memory itself does not have them", async () => {
    await say(sam, "The umbrella broke. We laughed about the rain.");
    expect(await found("umbrella")).toMatchObject([{ title: "Rain", sides: [{ content: "The umbrella broke. We laughed about the rain." }] }]);
    expect(await found("umbrella wet")).toHaveLength(1); // one word here, one there
    expect(await found("rain")).toMatchObject([{ title: "Rain", sides: [] }]);
    await love(sam, true);
    expect(await found("rain")).toMatchObject([{ sides: [{ name: "Sam", heart: true, content: null }] }]);
    expect(await found("umbrella snow")).toEqual([]);
    await say(stranger, "umbrella", (await db.memoryEntry.findFirstOrThrow({ where: { trip: { coupleSpaceId: stranger.coupleSpaceId } } })).id);
    expect(await found("umbrella")).toHaveLength(1);
  });

  it("SECURITY: the chatbot never gets it, neither one's own nor the other's", async () => {
    await say(sam, "SECRET of Sam", old);
    await say(alex, "SECRET of Alex", old);
    await love(sam, true, old);
    for (const who of [alex, sam]) {
      await allowMemoryFor(db, who, old);
      expect(await memoryNotesFor(db, who)).toEqual([{ title: "Memory A", date: "2026-03-01", trip: "Trip A", text: "text" }]);
    }
  });

  it("is in the trip book and in the download", async () => {
    await say(sam, "I loved the rain.");
    await love(sam, true);
    const memory = (await getTripBookFor(db, alex.coupleSpaceId, tripId))!.days.flatMap((day) => day.memories).find((m) => m.id === id);
    expect(memory).toMatchObject({ author: { name: "Alex" }, sides: [{ name: "Sam", heart: true, content: "I loved the rain." }] });

    const book = await readBookFor(db, alex);
    const json = dataJson(book, new Date(0));
    expect(JSON.parse(json).trips[0].memories).toMatchObject([
      { title: "Memory A", writtenBy: null, sides: [] },
      { title: "Rain", writtenBy: "Alex", sides: [{ from: "Sam", heart: true, text: "I loved the rain." }] },
    ]);
    expect(json).not.toContain(sam.userId);
    const text = memoriesText(book, { t: createT("en"), locale: "en" });
    for (const part of ["Rain\nWritten by Alex\n\nWe got wet.\n\nSam's side\n❤\nI loved the rain."]) expect(text).toContain(part);
  });
});

describe("leaving the book", () => {
  it("takes one's own side along; memories stay, without the name", async () => {
    await say(sam, "words of Sam");
    await say(alex, "words of Alex", old);
    const bySam = (await createMemoryFor(db, sam, tripId, { ...input, title: "By Sam" }))!;
    await say(alex, "also mine", bySam);
    expect(await leaveBookFor(db, sam, { alone: false, deleteMyPhotos: false })).toBe("left");
    expect((await read()).sides).toEqual([]);
    expect((await read(old)).sides).toMatchObject([{ content: "words of Alex" }]);
    expect(await read(bySam)).toMatchObject({ title: "By Sam", author: null, sides: [{ content: "also mine" }] });
  });
});
