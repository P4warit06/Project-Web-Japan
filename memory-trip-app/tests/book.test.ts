// The trip book: what goes into it, in which order, and how large the photos are on paper.
import { beforeEach, describe, expect, it } from "vitest";
import { getTripBookFor } from "@/features/book/core";
import { isEmptyBook, photoRows, toBook, type BookSource } from "@/features/book/layout";
import { MAX_BOOK_MEMORIES, MAX_BOOK_PHOTOS } from "@/features/book/types";
import type { MediaDTO } from "@/features/media/types";
import { actorOf, addPartner, resetDb, seedTwoCouples, testDb } from "./support/db";

const photo = (id: string, width = 1200, height = 800, memoryId: string | null = null, takenAt: string | null = null): MediaDTO => ({
  id, tripId: "t", memoryId, width, height, thumbUrl: `/${id}/thumb`, fullUrl: `/${id}/full`, takenAt, createdAt: "2026-01-01T00:00:00.000Z",
});
const memory = (id: string, happenedAt: string) => ({ id, title: id, content: "text", happenedAt: `${happenedAt}:00.000Z`, author: null, sides: [] });
const trip = (change: Partial<BookSource> = {}): BookSource => ({
  id: "t", title: "Kyoto", description: null, startDate: "2026-04-01", endDate: "2026-04-05",
  people: ["Alex", "Sam"], cover: null, places: [], memories: [], media: [], ...change,
});
const idsOf = (rows: { photos: { id: string }[] }[]) => rows.map((row) => row.photos.map((p) => p.id));

describe("rows of photos", () => {
  const rule = { full: 2, least: 1.3 };

  it("fills a row before it begins the next one, and keeps the order", () => {
    expect(idsOf(photoRows(["a", "b", "c"].map((id) => photo(id)), rule))).toEqual([["a", "b"], ["c"]]);
    expect(photoRows([], rule)).toEqual([]);
  });

  it("leaves room beside a single upright photo, or it would fill the page", () => {
    const [upright] = photoRows([photo("a", 750, 1000)], rule);
    expect(upright.spare).toBeCloseTo(1.3 - 0.75);
    const [landscape] = photoRows([photo("a", 1500, 1000)], rule);
    expect(landscape.spare).toBe(0);
  });

  it("takes the small file only where it is sharp enough on paper", () => {
    const [alone] = photoRows([photo("a", 2000, 1000)], rule);
    expect(alone.photos[0]).toMatchObject({ thumbUrl: "/a/thumb", paperUrl: "/a/full", side: 1280 }); // 160 mm, 8 pixels for each
    const [four] = photoRows(["a", "b", "c", "d"].map((id) => photo(id, 1000, 1000)), { full: 4, least: 4 });
    expect(four.photos[0]).toMatchObject({ paperUrl: "/a/thumb", side: 480 });
  });

  it("asks for enough pixels on the longer side of an upright photo", () => {
    const [{ photos }] = photoRows([photo("a", 500, 1000), photo("b", 1500, 1000)], rule);
    expect(photos[0].side).toBe(640); // 40 mm wide, so 80 mm high
    expect(photos[1].side).toBe(960);
  });

  it("keeps an extremely long photo on the page", () => {
    expect(photoRows([photo("a", 10_000, 100)], rule)[0].photos[0].ratio).toBe(3);
    expect(photoRows([photo("a", 0, 0)], rule)[0].photos[0].ratio).toBe(1);
  });
});

describe("the book", () => {
  it("puts memories under their day and counts the days of the trip", () => {
    const memories = [memory("before", "2026-03-31T09:00"), memory("a", "2026-04-01T08:00"), memory("b", "2026-04-01T23:59"), memory("c", "2026-04-03T00:00")];
    const { days } = toBook(trip({ memories }));
    expect(days.map(({ day, number, memories }) => [day, number, memories.map((m) => m.id)])).toEqual([
      ["2026-03-31", null, ["before"]],
      ["2026-04-01", 1, ["a", "b"]],
      ["2026-04-03", 3, ["c"]],
    ]);
  });

  it("counts no days if the trip has no dates", () => {
    const { days } = toBook(trip({ startDate: null, endDate: null, memories: [memory("a", "2026-04-01T08:00")] }));
    expect(days[0].number).toBeNull();
  });

  it("shows the photos of a memory with it, and the others at the end", () => {
    const media = [photo("p1", 1200, 800, "a"), photo("p2"), photo("p3"), photo("p4", 1200, 800, "a")];
    const book = toBook(trip({ memories: [memory("a", "2026-04-01T08:00")], media, cover: media[2] }));
    expect(idsOf(book.days[0].memories[0].rows)).toEqual([["p1", "p4"]]);
    expect(idsOf(book.morePhotos)).toEqual([["p2"]]); // p3 is on the cover already
  });

  it("shows photos without a memory on the day they were taken, also when nothing is written about that day", () => {
    const taken = (id: string, time: string) => photo(id, 1200, 800, null, `${time}:00.000Z`);
    const media = [taken("cover", "2026-04-01T07:00"), taken("p1", "2026-04-01T09:00"), taken("p2", "2026-04-02T23:59"), taken("late", "2026-04-09T10:00"), photo("undated")];
    const book = toBook(trip({ memories: [memory("a", "2026-04-01T08:00")], media }));
    expect(book.days.map((d) => [d.day, d.number, d.memories.length, ...idsOf(d.photos)])).toEqual([
      ["2026-04-01", 1, 1, ["p1"]],
      ["2026-04-02", 2, 0, ["p2"]],
      ["2026-04-09", null, 0, ["late"]],
    ]);
    expect(idsOf(book.morePhotos)).toEqual([["undated"]]);
  });

  it("chooses a cover if nobody did: rather one that the story does not show again", () => {
    const memories = [memory("a", "2026-04-01T08:00"), memory("b", "2026-04-02T08:00")];
    const ofB = photo("ofB", 1200, 800, "b");
    const coverOf = (media: MediaDTO[]) => toBook(trip({ memories, media })).cover?.photos[0].id;
    expect(coverOf([ofB, photo("loose")])).toBe("loose");
    expect(coverOf([ofB, photo("ofA", 1200, 800, "a")])).toBe("ofA"); // the first in the story, not the first uploaded
    expect(coverOf([])).toBeUndefined();
  });

  it("is empty without memories and photos, even if there are places", () => {
    const places = [{ id: "p", tripId: "t", name: "Gion", address: null, note: null, latitude: null, longitude: null }];
    expect(isEmptyBook(toBook(trip({ places })))).toBe(true);
    expect(isEmptyBook(toBook(trip({ media: [photo("a")] })))).toBe(false);
    expect(isEmptyBook(toBook(trip({ memories: [memory("a", "2026-04-01T08:00")] })))).toBe(false);
  });
});

describe("reading it from the database", () => {
  const db = testDb();
  let s: Awaited<ReturnType<typeof seedTwoCouples>>;
  beforeEach(async () => {
    await resetDb(db);
    s = await seedTwoCouples(db);
  });

  let n = 0;
  const media = (createdAt: string, memoryEntryId: string | null = null) => {
    n += 1;
    return {
      id: `m${n}`, coupleSpaceId: s.a.space.id, tripId: s.a.trip.id, memoryEntryId, storageKey: `full/${n}`, thumbnailKey: `thumb/${n}`,
      mimeType: "image/webp", sizeBytes: 1, width: 1200, height: 800, createdAt: new Date(createdAt),
    };
  };

  it("reads both names, the memories from the oldest on, and the cover", async () => {
    await addPartner(db, s.a.space.id, "Sam");
    await db.memoryEntry.create({ data: { id: "early", tripId: s.a.trip.id, title: "Early", content: "x", happenedAt: new Date("2026-02-01T10:00:00Z") } });
    const cover = media("2026-03-02");
    await db.mediaAsset.createMany({ data: [media("2026-03-01"), cover] });
    await db.trip.update({ where: { id: s.a.trip.id }, data: { coverMediaId: cover.id, startDate: new Date("2026-02-01"), endDate: new Date("2026-03-01") } });

    const book = (await getTripBookFor(db, actorOf(s.a), s.a.trip.id))!;
    expect(book.people).toEqual(["User A", "Sam"]);
    expect(book.days.map((day) => [day.day, day.number, day.memories[0].title])).toEqual([["2026-02-01", 1, "Early"], ["2026-03-01", 29, "Memory A"]]);
    expect(book.cover!.photos[0].id).toBe(cover.id);
    expect(book.places).toEqual([{ id: s.a.place.id, name: "Place A", address: null, note: null }]);
    expect(book.missing).toEqual({ memories: 0, photos: 0 });
  });

  it("says what does not fit, and rather leaves out photos without a memory", async () => {
    const tripId = s.a.trip.id;
    await db.memoryEntry.createMany({
      data: Array.from({ length: MAX_BOOK_MEMORIES + 4 }, (_, i) => ({ tripId, title: `${i}`, content: "x", happenedAt: new Date(Date.UTC(2026, 0, 1, i)) })),
    });
    const first = await db.memoryEntry.findFirstOrThrow({ where: { tripId, title: "0" } });
    await db.mediaAsset.createMany({ data: [...Array.from({ length: MAX_BOOK_PHOTOS + 1 }, () => media("2026-01-01")), media("2026-06-02", first.id), media("2026-06-01", first.id)] });

    const book = (await getTripBookFor(db, actorOf(s.a), tripId))!;
    expect(book.missing).toEqual({ memories: 5, photos: 3 });
    expect(book.days.flatMap((day) => day.memories)).toHaveLength(MAX_BOOK_MEMORIES);
    expect(idsOf(book.days[0].memories[0].rows)).toEqual([[`m${n}`, `m${n - 1}`]]); // oldest first
  });
});
