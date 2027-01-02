// Favourite photos: everybody has only their own heart to give, and a list of photos with hearts leaves none of them out.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/features/audit/core";
import { getTripBookFor } from "@/features/book/core";
import { MAX_BOOK_PHOTOS } from "@/features/book/types";
import { PAGE_SIZE } from "@/features/common/pagination";
import { initialFormState } from "@/features/common/types";
import { setPhotoHeartsAction } from "@/features/media/actions";
import { getMediaFor, listMediaFor, setPhotoHeartsFor } from "@/features/media/core";
import { getTidyFor } from "@/features/media/tidy";
import { MAX_PHOTOS_AT_ONCE, TIDY_PAGE_SIZE, type Hearts, type StillToTidy } from "@/features/media/types";
import { createPrismaClient } from "@/lib/db-client";
import { actorOf, addPartner, resetDb, seedTwoCouples, testDb } from "./support/db";

/** Whoever is signed in. */
const session = vi.hoisted(() => ({ user: { id: "", coupleSpaceId: "" } }));
vi.mock("@/features/auth/dal", () => ({ requireMember: async () => session.user }));
vi.mock("@/lib/db", async () => ({ db: (await import("./support/db")).testDb() }));
vi.mock("@/features/media/service", () => ({ deleteMarkedFilesLater: () => {} }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ refresh }));

const db = testDb();
const second = createPrismaClient(process.env.TEST_DATABASE_URL!); // the other phone
afterAll(() => second.$disconnect());

let s: Awaited<ReturnType<typeof seedTwoCouples>>;
let [alex, sam, stranger]: Actor[] = [];
let trip: string;
beforeEach(async () => {
  await resetDb(db);
  s = await seedTwoCouples(db);
  [alex, stranger] = [actorOf(s.a), actorOf(s.b)];
  sam = { ...alex, userId: (await addPartner(db, alex.coupleSpaceId, "Sam")).id };
  trip = s.a.trip.id;
  refresh.mockClear();
});

let made = 0;
type PhotoOf = { takenAt?: string | null; tripId?: string; memoryEntryId?: string; createdAt?: string };
/** Writes photos into the book of Alex and Sam, or of somebody else. Returns their ids. */
async function photos(list: PhotoOf[], who = s.a): Promise<string[]> {
  const data = list.map(({ takenAt, createdAt, ...more }) => {
    const key = `photo-${made++}`;
    return {
      id: key, coupleSpaceId: who.space.id, tripId: who.trip.id, storageKey: key, thumbnailKey: `${key}-t`, mimeType: "image/webp", sizeBytes: 1, width: 4, height: 3,
      takenAt: takenAt ? new Date(takenAt) : null, ...(createdAt && { createdAt: new Date(createdAt) }), ...more,
    };
  });
  await db.mediaAsset.createMany({ data });
  return data.map(({ id }) => id);
}
const love = (who: Actor, ids: string[], on = true) => setPhotoHeartsFor(db, who, ids, on);
const names = async (id: string) => (await getMediaFor(db, alex.coupleSpaceId, id))!.hearts.map((person) => person.name).sort();
const idsOf = (items: { id: string }[]) => items.map(({ id }) => id);

/** Turns all pages of a list. `between`: what happens while somebody looks at a page. */
async function allPages(list: (cursor?: string) => Promise<{ items: { id: string }[]; nextCursor: string | null }>, between?: (shown: string[]) => Promise<unknown>) {
  const seen: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await list(cursor);
    seen.push(...idsOf(page.items));
    cursor = page.nextCursor ?? undefined;
    await between?.(idsOf(page.items));
  } while (cursor);
  return seen;
}

describe("giving a heart", () => {
  const send = (user: Actor, fields: [string, string][]) => {
    session.user = { id: user.userId, coupleSpaceId: user.coupleSpaceId };
    const form = new FormData();
    for (const [name, value] of fields) form.append(name, value);
    return setPhotoHeartsAction(initialFormState, form);
  };

  it("everybody gives and takes their own, and both see both", async () => {
    const [id] = await photos([{}]);
    expect(await names(id)).toEqual([]);
    expect(await send(alex, [["photo", id], ["on", "true"]])).toEqual({ ok: true });
    expect(await names(id)).toEqual(["User A"]);
    expect(await send(sam, [["photo", id], ["on", "true"]])).toEqual({ ok: true });
    expect(await names(id)).toEqual(["Sam", "User A"]);
    expect(await send(alex, [["photo", id], ["on", "false"]])).toEqual({ ok: true });
    expect(await names(id)).toEqual(["Sam"]);
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it("SECURITY: nobody gives or takes one for somebody else, whatever the form says", async () => {
    const [id] = await photos([{}]);
    await love(sam, [id]);
    await send(alex, [["photo", id], ["on", "false"], ["userId", sam.userId], ["id", sam.userId]]);
    expect(await names(id)).toEqual(["Sam"]);
    await love(sam, [id], false);
    await send(alex, [["photo", id], ["on", "true"], ["userId", sam.userId]]);
    expect(await names(id)).toEqual(["User A"]);
  });

  it("SECURITY: a photo of another book is not found, and the others are not held up by it", async () => {
    const [[mine], [theirs]] = [await photos([{}]), await photos([{}], s.b)];
    const notFound = { ok: false, formError: "errors.notFound" };
    expect(await send(alex, [["photo", theirs], ["on", "true"]])).toEqual(notFound);
    expect(await love(alex, [mine, theirs])).toBe(1);
    await db.photoHeart.create({ data: { mediaId: theirs, userId: stranger.userId } });
    expect(await love(alex, [theirs], false)).toBe(0);
    const { userId } = stranger;
    expect(await db.photoHeart.findMany({ where: { mediaId: theirs } })).toEqual([{ mediaId: theirs, userId }]);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("the same tap twice is one heart, also from two phones at the same moment", async () => {
    const ids = await photos([{}, {}]);
    await love(alex, [ids[0]]);
    expect(await Promise.all([db, second, db, second].map((client) => setPhotoHeartsFor(client, alex, [...ids, ids[1]], true)))).toEqual([2, 2, 2, 2]);
    expect(await db.photoHeart.count()).toBe(2);
    expect(await Promise.all([db, second].map((client) => setPhotoHeartsFor(client, alex, ids, false)))).toEqual([2, 2]);
    expect(await db.photoHeart.count()).toBe(0);
  });

  it("works for up to 200 photos in one go, and wants to know which ones and what", async () => {
    const ids = await photos(Array.from({ length: MAX_PHOTOS_AT_ONCE + 1 }, () => ({})));
    const fields = (some: string[], on = "true") => [...some.map((id): [string, string] => ["photo", id]), ["on", on] satisfies [string, string]];
    expect(await send(alex, fields(ids))).toMatchObject({ ok: false });
    expect(await send(alex, fields([]))).toMatchObject({ ok: false, fieldErrors: { photo: "errors.noPhotoTicked" } });
    expect(await send(alex, fields([ids[0]], "maybe"))).toMatchObject({ ok: false });
    expect(await db.photoHeart.count()).toBe(0);
    expect(await send(alex, fields(ids.slice(1)))).toEqual({ ok: true });
    expect(await db.photoHeart.count({ where: { userId: alex.userId } })).toBe(MAX_PHOTOS_AT_ONCE);
  });

  it("stands in no log", async () => {
    const [id] = await photos([{}]);
    await love(alex, [id]);
    await love(alex, [id], false);
    expect(await db.auditLog.count()).toBe(0);
  });
});

describe("the gallery with hearts", () => {
  const view = async (hearts: Hearts, who = alex, tripId?: string) => idsOf((await listMediaFor(db, who, { hearts, tripId })).items).sort();

  it("shows those with one's own heart, with any, or those that both love, of everything or of one trip", async () => {
    const other = await db.trip.create({ data: { coupleSpaceId: alex.coupleSpaceId, title: "Another" } });
    const [onlyAlex, onlySam, both, nobody, elsewhere] = await photos([{}, {}, {}, {}, { tripId: other.id }]);
    await love(alex, [onlyAlex, both, elsewhere]);
    await love(sam, [onlySam, both, elsewhere]);
    const [[theirs]] = [await photos([{}], s.b)];
    await love(stranger, [theirs]);

    expect(await view("mine")).toEqual([onlyAlex, both, elsewhere].sort());
    expect(await view("mine", sam)).toEqual([onlySam, both, elsewhere].sort());
    expect(await view("any")).toEqual([onlyAlex, onlySam, both, elsewhere].sort());
    for (const who of [alex, sam]) expect(await view("both", who)).toEqual([both, elsewhere].sort());
    expect(await view("both", alex, trip)).toEqual([both]);
    expect(await view("any", stranger)).toEqual([theirs]);
    expect(idsOf((await listMediaFor(db, alex, { tripId: trip })).items)).toContain(nobody);
  });

  const n = 2 * PAGE_SIZE + 5;
  /** Many of the same day and of the same moment, and some without a date. */
  const many = () => photos(Array.from({ length: 2 * n }, (_, i) => ({ takenAt: i % 7 === 0 ? null : `2026-03-0${(i % 5) + 1}`, createdAt: `2026-04-01T00:00:0${i % 3}Z` })));

  it("turning the pages shows every one of them once, in the order of the gallery", async () => {
    const ids = await many();
    const loved = ids.filter((_, i) => i % 2 === 0);
    await love(alex, loved);
    const inOrder = await allPages((cursor) => listMediaFor(db, alex, { cursor }));
    expect(inOrder).toHaveLength(2 * n);
    const seen = await allPages((cursor) => listMediaFor(db, alex, { cursor, hearts: "mine" }));
    expect(seen).toEqual(inOrder.filter((id) => loved.includes(id)));
  });

  it("goes on behind a photo that has lost its heart meanwhile", async () => {
    const ids = await many();
    await love(alex, ids);
    const seen = await allPages((cursor) => listMediaFor(db, alex, { cursor, hearts: "mine" }), (shown) => love(alex, shown, false));
    expect(seen.toSorted()).toEqual(ids.toSorted());
  });

  it("SECURITY: a photo of another book leads nowhere", async () => {
    const [theirs] = await photos([{ takenAt: "2030-01-01" }], s.b);
    await love(alex, await photos([{ takenAt: "2026-03-01" }]));
    expect(await listMediaFor(db, alex, { cursor: theirs, hearts: "mine" })).toEqual({ items: [], nextCursor: null });
  });
});

describe("tidying", () => {
  it("knows one's own hearts and no others", async () => {
    const [a, b, c] = await photos([{ takenAt: "2026-03-03" }, { takenAt: "2026-03-02" }, { takenAt: "2026-03-01" }]);
    await love(alex, [a, b]);
    await love(sam, [b, c]);
    const loved = async (who: Actor) => (await getTidyFor(db, who, trip)).photos.map((photo) => photo.loved);
    expect(await loved(alex)).toEqual([true, true, false]);
    expect(await loved(sam)).toEqual([false, true, true]);
  });

  // The same weakness that a list with hearts would have: the last photo of a page does not belong to the list any more.
  it.each<[StillToTidy, object]>([
    ["loose", { memoryEntryId: "a memory" }],
    ["undated", { takenAt: new Date("2026-03-01") }],
  ])("the list of those that are %s goes on behind one that is tidied by now", async (only, done) => {
    const ids = await photos(Array.from({ length: TIDY_PAGE_SIZE + 5 }, (_, i) => ({ createdAt: `2026-04-01T00:00:0${i % 3}Z` })));
    const tidy = (cursor?: string) => getTidyFor(db, alex, trip, { only, cursor }).then(({ photos, nextCursor }) => ({ items: photos, nextCursor }));
    const first = await tidy();
    const data = "memoryEntryId" in done ? { memoryEntryId: s.a.memory.id } : done;
    await db.mediaAsset.update({ where: { id: first.nextCursor! }, data });
    const rest = await tidy(first.nextCursor!);
    expect([...idsOf(first.items), ...idsOf(rest.items)].toSorted()).toEqual(ids.toSorted());
  });
});

describe("the trip book", () => {
  const inBook = async (hearts?: Hearts) => {
    const book = (await getTripBookFor(db, alex, trip, hearts))!;
    const rows = [...book.days.flatMap((day) => [...day.memories.flatMap((memory) => memory.rows), ...day.photos]), ...book.morePhotos];
    return { cover: book.cover && book.cover.photos[0].id, ids: idsOf(rows.flatMap((row) => row.photos)).sort(), count: book.photoCount, missing: book.missing };
  };

  it("takes all photos, those with a heart, or those that both love; a chosen cover stays", async () => {
    const memoryEntryId = s.a.memory.id;
    const [cover, one, both, none] = await photos([{}, { memoryEntryId }, { memoryEntryId, takenAt: "2026-03-01" }, { takenAt: "2026-03-01" }]);
    await db.trip.update({ where: { id: trip }, data: { coverMediaId: cover } });
    await love(alex, [both]);
    await love(sam, [one, both]);
    const missing = { memories: 0, photos: 0 };
    expect(await inBook()).toEqual({ cover, ids: [one, both, none].sort(), count: 4, missing });
    expect(await inBook("any")).toEqual({ cover, ids: [one, both].sort(), count: 2, missing });
    expect(await inBook("both")).toEqual({ cover, ids: [both], count: 1, missing });
  });

  it("has room for 300 of them, and the others do not count", async () => {
    const ids = await photos(Array.from({ length: MAX_BOOK_PHOTOS + 50 }, () => ({})));
    const [cover, ...loved] = ids.slice(0, MAX_BOOK_PHOTOS + 2);
    await db.trip.update({ where: { id: trip }, data: { coverMediaId: cover } });
    for (let i = 0; i < loved.length; i += 100) await love(sam, loved.slice(i, i + 100));
    expect((await inBook()).missing.photos).toBe(50);
    expect(await inBook("any")).toMatchObject({ cover, count: MAX_BOOK_PHOTOS + 1, missing: { photos: 1 } });
    await love(sam, [loved[0]], false);
    expect(await inBook("any")).toMatchObject({ ids: loved.slice(1).sort(), count: MAX_BOOK_PHOTOS, missing: { photos: 0 } });
  });
});
