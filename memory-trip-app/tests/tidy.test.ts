// Many photos at once: into a memory, out of it, a new memory with them, deleting them. What one of the two has just done
// is never undone by the other one without saying so, and nothing of another trip or another book ever changes.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NEW_ID, WAS } from "@/features/common/form-values";
import { initialFormState } from "@/features/common/types";
import { deletePhotosAction, putIntoMemoryAction, writeMemoryWithAction } from "@/features/media/actions";
import { likelyMemory, NEW_MEMORY, oldestMoment } from "@/features/media/likely-memory";
import { deletePhotosFor, getTidyFor, putIntoMemoryFor, writeMemoryWithFor } from "@/features/media/tidy";
import { MAX_PHOTOS_AT_ONCE, NO_MEMORY, TIDY_PAGE_SIZE } from "@/features/media/types";
import { createPrismaClient } from "@/lib/db-client";
import { addPartner, resetDb, seedTwoCouples, testDb } from "./support/db";

/** Whoever is signed in. */
const session = vi.hoisted(() => ({ user: { id: "", coupleSpaceId: "" } }));
vi.mock("@/features/auth/dal", () => ({ requireMember: async () => session.user }));
vi.mock("@/lib/db", async () => ({ db: (await import("./support/db")).testDb() }));
vi.mock("@/features/media/service", () => ({ deleteMarkedFilesLater: () => {} }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ refresh }));

const db = testDb();
let s: Awaited<ReturnType<typeof seedTwoCouples>>;
let other: { tripId: string; memoryId: string }; // another trip of the same book
beforeEach(async () => {
  await resetDb(db);
  s = await seedTwoCouples(db);
  session.user = { id: s.a.user.id, coupleSpaceId: s.a.space.id };
  const trip = await db.trip.create({ data: { coupleSpaceId: s.a.space.id, title: "Another trip" } });
  const memory = await db.memoryEntry.create({ data: { tripId: trip.id, title: "There", content: "x", happenedAt: new Date() } });
  other = { tripId: trip.id, memoryId: memory.id };
  refresh.mockClear();
});

let made = 0;
type PhotoOf = { who?: typeof s.a; tripId?: string; memoryId?: string; takenAt?: string };
async function photo({ who = s.a, tripId = who.trip.id, memoryId, takenAt }: PhotoOf = {}) {
  const key = `${who.space.id}/${made++}`;
  const { id } = await db.mediaAsset.create({
    data: {
      coupleSpaceId: who.space.id, tripId, memoryEntryId: memoryId, storageKey: key, thumbnailKey: `${key}-t`, mimeType: "image/webp",
      sizeBytes: 1, width: 4, height: 3, takenAt: takenAt && new Date(takenAt),
    },
  });
  return id;
}
const memoryOf = async (id: string) => (await db.mediaAsset.findUniqueOrThrow({ where: { id } })).memoryEntryId;
const takenAt = async (id: string) => (await db.mediaAsset.findUniqueOrThrow({ where: { id } })).takenAt?.toISOString() ?? null;
const inA = (...ids: string[]) => ({ tripId: s.a.trip.id, ids });
const actor = () => ({ coupleSpaceId: s.a.space.id, userId: s.a.user.id });
const secondMemory = () => db.memoryEntry.create({ data: { tripId: s.a.trip.id, title: "Second", content: "x", happenedAt: new Date("2026-03-02T09:00:00Z") } });
const words = { title: "New", content: "So many photos", happenedAt: new Date("2026-03-05T08:30:00Z"), mood: null, tags: [] };

describe("the page", () => {
  it("has the photos of this trip only, what is still to do, and its memories", async () => {
    const loose = await photo({ takenAt: "2026-03-01T10:00:00Z" });
    const undated = await photo({ memoryId: s.a.memory.id });
    await photo({ tripId: other.tripId });
    await photo({ who: s.b });
    const view = (only?: "loose" | "undated") => getTidyFor(db, s.a.space.id, s.a.trip.id, { only });
    const all = await view();
    expect(all.photos.map((p) => p.id)).toEqual([undated, loose]); // as in the gallery: without a date first
    expect(all.photos[1]).toEqual({ id: loose, memoryId: null, takenAt: "2026-03-01T10:00:00.000Z", thumbUrl: `/api/media/${loose}?size=thumb` });
    expect(all).toMatchObject({ nextCursor: null, counts: { all: 2, loose: 1, undated: 1 }, memories: [{ id: s.a.memory.id, title: "Memory A" }] });
    expect((await view("loose")).photos.map((p) => p.id)).toEqual([loose]);
    expect((await view("undated")).photos.map((p) => p.id)).toEqual([undated]);
  });

  it("SECURITY: shows nothing of another book", async () => {
    await photo({ who: s.b, memoryId: s.b.memory.id });
    expect(await getTidyFor(db, s.a.space.id, s.b.trip.id)).toEqual({ photos: [], nextCursor: null, counts: { all: 0, loose: 0, undated: 0 }, memories: [] });
  });

  it("goes on after the first 500", async () => {
    const row = (i: number) => ({
      coupleSpaceId: s.a.space.id, tripId: s.a.trip.id, storageKey: `many${i}`, thumbnailKey: `many${i}-t`, mimeType: "image/webp", sizeBytes: 1, width: 4, height: 3,
    });
    await db.mediaAsset.createMany({ data: Array.from({ length: TIDY_PAGE_SIZE + 3 }, (_, i) => row(i)) });
    const first = await getTidyFor(db, s.a.space.id, s.a.trip.id, { only: "loose" });
    expect(first.photos).toHaveLength(TIDY_PAGE_SIZE);
    const rest = await getTidyFor(db, s.a.space.id, s.a.trip.id, { only: "loose", cursor: first.nextCursor! });
    expect(rest).toMatchObject({ nextCursor: null, counts: { all: TIDY_PAGE_SIZE + 3 } });
    expect(new Set([...first.photos, ...rest.photos].map((p) => p.id)).size).toBe(TIDY_PAGE_SIZE + 3);
  });
});

describe("into a memory", () => {
  it("puts them there, and gives those without a date its day", async () => {
    const [none, known] = [await photo(), await photo({ takenAt: "2026-02-27T21:45:10Z" })];
    expect(await putIntoMemoryFor(db, s.a.space.id, inA(none, known), s.a.memory.id)).toBeNull();
    expect([await memoryOf(none), await memoryOf(known)]).toEqual([s.a.memory.id, s.a.memory.id]);
    expect([await takenAt(none), await takenAt(known)]).toEqual(["2026-03-01T00:00:00.000Z", "2026-02-27T21:45:10.000Z"]);
  });

  it("and out again, which leaves the day", async () => {
    const id = await photo({ memoryId: s.a.memory.id, takenAt: "2026-03-01T10:00:00Z" });
    expect(await putIntoMemoryFor(db, s.a.space.id, { ...inA(id), was: { [id]: s.a.memory.id } }, null)).toBeNull();
    expect([await memoryOf(id), await takenAt(id)]).toEqual([null, "2026-03-01T10:00:00.000Z"]);
  });

  it("SECURITY: neither photos nor memories of another trip or another book", async () => {
    const mine = await photo();
    const elsewhere = [await photo({ tripId: other.tripId, memoryId: other.memoryId }), await photo({ who: s.b, memoryId: s.b.memory.id })];
    const before = await Promise.all(elsewhere.map(memoryOf));
    for (const target of [s.b.memory.id, other.memoryId, "no-such-memory"]) {
      expect(await putIntoMemoryFor(db, s.a.space.id, inA(mine), target)).toBe("notFound");
    }
    expect(await memoryOf(mine)).toBeNull();
    for (const target of [s.a.memory.id, null]) {
      expect(await putIntoMemoryFor(db, s.a.space.id, inA(...elsewhere), target)).toBe("notFound");
      expect(await putIntoMemoryFor(db, s.a.space.id, { ...inA(mine, ...elsewhere), was: { [mine]: s.a.memory.id } }, target)).toBeNull();
      expect(await memoryOf(mine)).toBe(target);
    }
    expect(await putIntoMemoryFor(db, s.a.space.id, { tripId: s.b.trip.id, ids: elsewhere }, s.b.memory.id)).toBe("notFound");
    expect(await Promise.all(elsewhere.map(memoryOf))).toEqual(before);
  });

  it("does not take a photo out of a memory the person does not know of, and then changes nothing at all", async () => {
    const second = await secondMemory();
    const [free, moved] = [await photo(), await photo({ memoryId: second.id })];
    const ticked = inA(free, moved);
    for (const was of [undefined, {}, { [moved]: s.a.memory.id }]) {
      expect(await putIntoMemoryFor(db, s.a.space.id, { ...ticked, was }, s.a.memory.id)).toBe("moved");
      expect(await putIntoMemoryFor(db, s.a.space.id, { ...ticked, was }, null)).toBe("moved");
      expect(await writeMemoryWithFor(db, actor(), { ...ticked, was }, words)).toBe("moved");
      expect(await deletePhotosFor(db, actor(), { ...ticked, was })).toBe("moved");
    }
    expect([await memoryOf(free), await memoryOf(moved), await db.memoryEntry.count({ where: { tripId: s.a.trip.id } })]).toEqual([null, second.id, 2]);
    // Put there already by the other one: the same wish, so nobody is asked.
    expect(await putIntoMemoryFor(db, s.a.space.id, ticked, second.id)).toBeNull();
    expect(await putIntoMemoryFor(db, s.a.space.id, { ...ticked, was: { [free]: second.id, [moved]: second.id } }, s.a.memory.id)).toBeNull();
    expect([await memoryOf(free), await memoryOf(moved)]).toEqual([s.a.memory.id, s.a.memory.id]);
  });
});

describe("a new memory with them", () => {
  it("is written by the person who did it, and has the photos", async () => {
    const [none, known] = [await photo(), await photo({ takenAt: "2026-03-05T08:30:00Z" })];
    const result = await writeMemoryWithFor(db, actor(), inA(none, known), words);
    const memory = await db.memoryEntry.findUniqueOrThrow({ where: { id: (result as { memoryId: string }).memoryId }, include: { media: true } });
    expect(memory).toMatchObject({ title: "New", authorId: s.a.user.id, tripId: s.a.trip.id, happenedAt: words.happenedAt });
    expect(memory.media.map((m) => m.id).sort()).toEqual([none, known].sort());
    expect(await takenAt(none)).toBe("2026-03-05T00:00:00.000Z");
  });

  it("is not written without a photo, or in another trip or book", async () => {
    const mine = await photo();
    for (const photos of [inA("gone"), { tripId: s.b.trip.id, ids: [mine] }, { tripId: other.tripId, ids: [mine] }, inA(await photo({ who: s.b }))]) {
      expect(await writeMemoryWithFor(db, actor(), photos, words)).toBe("notFound");
    }
    expect(await db.memoryEntry.count({ where: { title: "New" } })).toBe(0);
  });
});

describe("deleting", () => {
  it("puts them into the bin as one thing, clears the cover, and writes a line for each photo", async () => {
    const ids = [await photo(), await photo({ memoryId: s.a.memory.id }), await photo()];
    await db.trip.update({ where: { id: s.a.trip.id }, data: { coverMediaId: ids[0] } });
    const kept = await photo();
    const { entryId } = (await deletePhotosFor(db, actor(), { ...inA(...ids), was: { [ids[1]]: s.a.memory.id } })) as { entryId: string };
    expect((await db.mediaAsset.findMany({ select: { id: true } })).map((m) => m.id)).toEqual([kept]);
    expect((await db.binPhoto.findMany({ where: { entryId } })).map((m) => m.id).sort()).toEqual([...ids].sort());
    expect(await db.fileDeletion.count()).toBe(0); // the files stay as long as they can come back
    expect((await db.trip.findUniqueOrThrow({ where: { id: s.a.trip.id } })).coverMediaId).toBeNull();
    const lines = await db.auditLog.findMany({ where: { action: "photo.delete" } });
    expect(lines.map((line) => line.resourceId).sort()).toEqual([...ids].sort());
    expect(lines.every((line) => line.userId === s.a.user.id && line.resourceType === "photo" && line.coupleSpaceId === s.a.space.id)).toBe(true);
  });

  it("SECURITY: nothing of another trip or another book, and no line about it", async () => {
    const elsewhere = [await photo({ tripId: other.tripId }), await photo({ who: s.b })];
    expect(await deletePhotosFor(db, actor(), inA(...elsewhere))).toBe("notFound");
    expect(await deletePhotosFor(db, actor(), { tripId: s.b.trip.id, ids: elsewhere })).toBe("notFound");
    expect(await deletePhotosFor(db, actor(), inA(...elsewhere, await photo()))).toMatchObject({ entryId: expect.any(String) });
    expect([await db.mediaAsset.count(), await db.auditLog.count(), await db.binPhoto.count()]).toEqual([2, 1, 1]);
  });
});

describe("two people tidy at the same moment", () => {
  const second = createPrismaClient(process.env.TEST_DATABASE_URL!);

  it("nobody gets a deadlock, and each photo ends up in the memory of one of them", async () => {
    const sam = { coupleSpaceId: s.a.space.id, userId: (await addPartner(db, s.a.space.id)).id };
    const theirs = await secondMemory();
    for (let round = 0; round < 15; round++) {
      const ids = await Promise.all(Array.from({ length: 8 }, () => photo()));
      const answers = await Promise.all([
        putIntoMemoryFor(db, s.a.space.id, inA(...ids), s.a.memory.id),
        putIntoMemoryFor(second, sam.coupleSpaceId, inA(...[...ids].reverse()), theirs.id),
      ]);
      expect([...answers].sort()).toEqual(["moved", null].sort()); // the second one is asked again
      const ended = new Set(await Promise.all(ids.map(memoryOf)));
      expect([...ended]).toEqual([answers[0] === null ? s.a.memory.id : theirs.id]);
      const [one, two] = await Promise.all([
        deletePhotosFor(db, actor(), { ...inA(...ids), was: Object.fromEntries(ids.map((id) => [id, [...ended][0]!])) }),
        writeMemoryWithFor(second, sam, { ...inA(...ids), was: Object.fromEntries(ids.map((id) => [id, [...ended][0]!])) }, words),
      ]);
      // Deleted first: then there is nothing left to write about. Written first: then the other one looks again.
      if (typeof one === "string") expect(one).toBe("moved");
      else expect(two).toBe("notFound");
    }
    await second.$disconnect();
  });
});

describe("the forms", () => {
  const send = (action: typeof putIntoMemoryAction, fields: Record<string, string>, photos: string[]) => {
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    photos.forEach((id) => form.append("photo", id));
    return action(initialFormState, form);
  };

  it("say what is wrong", async () => {
    const id = await photo();
    const into = { tripId: s.a.trip.id, into: s.a.memory.id };
    expect(await send(putIntoMemoryAction, into, [])).toMatchObject({ ok: false, fieldErrors: { photo: "errors.noPhotoTicked" } });
    expect(await send(putIntoMemoryAction, into, Array(MAX_PHOTOS_AT_ONCE + 1).fill(id))).toMatchObject({ ok: false });
    expect(await send(putIntoMemoryAction, into, ["a' OR 1=1"])).toMatchObject({ ok: false });
    // Nothing chosen is not the same as "in no memory".
    for (const nothing of [{ tripId: s.a.trip.id }, { ...into, into: "" }]) {
      expect(await send(putIntoMemoryAction, nothing, [id])).toMatchObject({ ok: false, fieldErrors: { into: "errors.required" } });
    }
    expect(await send(writeMemoryWithAction, { tripId: s.a.trip.id, title: "", content: "x", happenedAt: "" }, [id])).toMatchObject({
      ok: false, fieldErrors: { title: "errors.required", happenedAt: "errors.required" },
    });
    expect(refresh).not.toHaveBeenCalled();
    expect(await send(deletePhotosAction, { tripId: s.a.trip.id }, ["gone"])).toEqual({ ok: false, formError: "errors.photosGone" });
    expect(refresh).toHaveBeenCalledOnce(); // it shows what is there now
  });

  it("do what they say, with what the page knew", async () => {
    const id = await photo({ memoryId: s.a.memory.id });
    const was = { [WAS]: JSON.stringify({ [id]: s.a.memory.id }) };
    const second = await secondMemory();
    for (const wrong of ["", "no JSON", "[1]", "null", '{"a b":"c"}']) {
      expect(await send(putIntoMemoryAction, { tripId: s.a.trip.id, into: second.id, [WAS]: wrong }, [id])).toEqual({ ok: false, formError: "errors.photosMoved" });
    }
    expect(await send(putIntoMemoryAction, { tripId: s.a.trip.id, into: NO_MEMORY, ...was }, [id])).toEqual({ ok: true });
    expect(await memoryOf(id)).toBeNull();
    expect(await send(putIntoMemoryAction, { tripId: s.a.trip.id, into: second.id }, [id])).toEqual({ ok: true });
    expect(await send(deletePhotosAction, { tripId: s.a.trip.id, [WAS]: JSON.stringify({ [id]: second.id }) }, [id])).toEqual({ ok: true, entryId: expect.any(String) });
    expect(await db.mediaAsset.count()).toBe(0);
  });

  it("write a new memory once, also when the answer got lost", async () => {
    const id = await photo();
    const newId = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
    const fields = { tripId: s.a.trip.id, title: "New", content: "x", happenedAt: "2026-03-05T08:30", [NEW_ID]: newId };
    for (let i = 0; i < 2; i++) expect(await send(writeMemoryWithAction, fields, [id])).toEqual({ ok: true, memoryId: newId });
    expect(await db.memoryEntry.count({ where: { title: "New" } })).toBe(1);
    expect(await memoryOf(id)).toBe(newId);
  });
});

describe("the memory the app offers first", () => {
  const on = (day: string | null, memoryId: string | null = null) => ({ takenAt: day && `${day}T10:00:00.000Z`, memoryId });
  const memory = (id: string, day: string) => ({ id, title: id, happenedAt: `${day}T20:00:00.000Z` });
  const memories = [memory("late", "2026-04-04"), memory("noon", "2026-04-04"), memory("early", "2026-04-03")];

  it("is the only one of that day; where none is, a new one; otherwise the person chooses", () => {
    expect(likelyMemory([on("2026-04-03"), on("2026-04-03"), on(null)], memories)).toBe("early");
    expect(likelyMemory([on("2026-04-05")], memories)).toBe(NEW_MEMORY);
    expect(likelyMemory([on("2026-04-04")], memories)).toBe("");
    expect(likelyMemory([on("2026-04-03"), on("2026-04-05")], memories)).toBe("");
    expect(likelyMemory([on(null)], memories)).toBe("");
    expect(likelyMemory([on(null)], [])).toBe(NEW_MEMORY);
    expect(likelyMemory([on("2026-04-03", "early"), on("2026-04-03")], memories)).toBe("early"); // the rest of the day
    expect(likelyMemory([on("2026-04-03", "late")], memories)).toBe(""); // has its memory: who knows where to
  });

  it("has the moment of the oldest photo", () => {
    expect(oldestMoment([on("2026-04-05"), on(null), on("2026-04-03")])).toBe("2026-04-03T10:00:00.000Z");
    expect(oldestMoment([on(null)])).toBeNull();
  });
});
