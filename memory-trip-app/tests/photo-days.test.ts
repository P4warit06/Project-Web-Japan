// When a photo was taken: read from the file, checked, stored, and used to put photos in order.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDashboardFor } from "@/features/dashboard/core";
import { PAGE_SIZE } from "@/features/common/pagination";
import { createMediaFor, listMediaFor, setPhotoDayFor } from "@/features/media/core";
import { takenAtIn, takenAtOfFile } from "@/features/media/exif";
import { handleUpload } from "@/features/media/http";
import { parsePhotos, photoDaySchema } from "@/features/media/schema";
import { byDay, byNewest, byOldest, readDay, readTakenAt } from "@/features/media/taken-at";
import { getMemoryFor } from "@/features/memories/core";
import { getTripFor } from "@/features/trips/core";
import { MemoryRateLimiter } from "@/lib/security/rate-limit";
import { LocalStorage } from "@/lib/storage/local";
import { makeJpeg } from "./support/images";
import { resetDb, seedTwoCouples, testDb } from "./support/db";

const NOW = new Date("2026-12-31T12:00:00Z");
const blob = (bytes: Uint8Array) => new Blob([new Uint8Array(bytes)]);

/** A photo as a phone makes it: with its date, and with the place where it was taken. */
const phonePhoto = (date = "2026:04:05 08:30:15", format: "jpeg" | "webp" = "jpeg") =>
  sharp({ create: { width: 40, height: 30, channels: 3, background: "#c85040" } })
    .withExif({
      IFD0: { Make: "Phone", DateTime: "2027:01:01 00:00:00" },
      IFD2: { DateTimeOriginal: date },
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "34/1 58/1 1/1", GPSLongitudeRef: "E", GPSLongitude: "135/1 46/1 21/1" },
    })
    [format]()
    .toBuffer();

/** The smallest block that has a date, in the byte order of an iPhone ("MM") or of most others ("II"). */
function exifBlock(date: string, little: boolean): Uint8Array {
  const tiff = new DataView(new ArrayBuffer(70));
  tiff.setUint16(0, little ? 0x4949 : 0x4d4d);
  tiff.setUint16(2, 42, little);
  tiff.setUint32(4, 8, little);
  const list = (at: number, tag: number, type: number, count: number, value: number) => {
    tiff.setUint16(at, 1, little);
    tiff.setUint16(at + 2, tag, little);
    tiff.setUint16(at + 4, type, little);
    tiff.setUint32(at + 6, count, little);
    tiff.setUint32(at + 10, value, little);
  };
  list(8, 0x8769, 4, 1, 26);
  list(26, 0x9003, 2, 20, 44);
  [...date].forEach((letter, i) => tiff.setUint8(44 + i, letter.charCodeAt(0)));
  return new Uint8Array([...Buffer.from("Exif\0\0", "latin1"), ...new Uint8Array(tiff.buffer)]);
}

describe("the date inside a photo", () => {
  it("is read from a JPEG, and it is the time of the shot, not of the last change", async () => {
    expect(await takenAtOfFile(blob(await phonePhoto()))).toBe("2026-04-05T08:30:15");
  });

  it.each([["MM", false], ["II", true]])("is read in both byte orders (%s)", (_, little) => {
    expect(takenAtIn(exifBlock("2026:04:05 23:59:58", little))).toBe("2026-04-05T23:59:58");
  });

  it("is found anywhere in a file that is not a JPEG (HEIC), also behind a mark without a date", async () => {
    const filler = new Uint8Array(700_000).fill(0x45); // "EEEE…", so the search begins often
    const bytes = new Uint8Array([...Buffer.from("\0\0\0\x18ftypheic"), ...exifBlock("nothing here at all", true), ...filler, ...exifBlock("2026:04:05 08:30:15", false)]);
    expect(await takenAtOfFile(blob(bytes))).toBe("2026-04-05T08:30:15");
  });

  it("is null for photos without one", async () => {
    expect(await takenAtOfFile(blob(await makeJpeg(40, 30)))).toBeNull();
    expect(await takenAtOfFile(blob(new Uint8Array()))).toBeNull();
    expect(await takenAtOfFile(blob(await phonePhoto("    :  :     :  :  ")))).toBeNull();
  });

  it("SECURITY: a broken or hostile file never throws and never takes long", async () => {
    const good = new Uint8Array(await phonePhoto());
    for (let cut = 0; cut < Math.min(good.length, 700); cut++) expect(() => takenAtIn(good.subarray(0, cut))).not.toThrow();
    for (let i = 0; i < 400; i++) {
      const block = exifBlock("2026:04:05 08:30:15", i % 2 === 0);
      block[6 + (i % 64)] = (i * 73) % 256;
      const found = takenAtIn(block);
      expect(found === null || /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(found)).toBe(true);
    }
    const start = performance.now();
    takenAtIn(new Uint8Array(Buffer.from("Exif\0\0II*\0\x08\0\0\0\xff\xff".repeat(200_000), "latin1")));
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe("a date that can be true", () => {
  it("keeps what a camera says", () => {
    expect(readTakenAt("2026-04-05T08:30:15", NOW)?.toISOString()).toBe("2026-04-05T08:30:15.000Z");
  });

  it.each([
    ["a clock that was never set", "1970-01-01T00:00:00"], ["the same, newer camera", "2000-01-01T00:00:31"], ["zeros", "0000-00-00T00:00:00"],
    ["the future", "2027-02-01T10:00:00"], ["no such day", "2026-02-31T10:00:00"], ["no such time", "2026-02-03T25:00:00"], ["24 o'clock", "2026-02-03T24:00:00"],
    ["no date", ""], ["something else", "2026-04-05T08:30:15'; DROP TABLE"],
  ])("takes no date rather than a wrong one: %s", (_, text) => expect(readTakenAt(text, NOW)).toBeNull());

  it("lets a person choose any day up to today, wherever on earth it is", () => {
    expect(readDay("1985-07-01", NOW)).toEqual(new Date("1985-07-01T00:00:00Z")); // a scanned print
    expect(readDay("2027-01-01", NOW)).not.toBeNull(); // already so in Tokyo
    expect(readDay("2027-01-02", NOW)).toBeNull();
    expect(readDay("2026-02-29", NOW)).toBeNull();
  });
});

const db = testDb();
let dir: string;
let storage: LocalStorage;
let s: Awaited<ReturnType<typeof seedTwoCouples>>;

beforeEach(async () => {
  await resetDb(db);
  s = await seedTwoCouples(db);
  dir = await mkdtemp(join(tmpdir(), "mt-days-"));
  storage = new LocalStorage(dir);
});
afterEach(() => rm(dir, { recursive: true, force: true }));

let made = 0;
/** Only the row: these tests are about dates. */
async function row(takenAt: string | null, { who = s.a, memoryId = null as string | null, createdAt = "2026-06-01T10:00:00Z" } = {}) {
  const key = `${who.space.id}/${made++}`;
  const { id } = await db.mediaAsset.create({
    data: {
      coupleSpaceId: who.space.id, tripId: who.trip.id, memoryEntryId: memoryId, storageKey: key, thumbnailKey: `${key}-t`,
      mimeType: "image/webp", sizeBytes: 1, width: 4, height: 3, createdAt: new Date(createdAt), takenAt: takenAt && new Date(`${takenAt}Z`),
    },
  });
  return id;
}
const takenAt = async (id: string) => (await db.mediaAsset.findUniqueOrThrow({ where: { id } })).takenAt?.toISOString().slice(0, 19) ?? null;

describe("upload", () => {
  const post = async (fields: Record<string, string>) => {
    const body = new FormData();
    body.set("file", new File([new Uint8Array(await phonePhoto())], "photo.jpg", { type: "image/jpeg" }));
    for (const [name, value] of Object.entries({ tripId: s.a.trip.id, ...fields })) body.set(name, value);
    const form = new Request("http://app.test/api/media", { method: "POST", body });
    const raw = await form.arrayBuffer();
    const headers = { host: "app.test", origin: "http://app.test", "content-type": form.headers.get("content-type")!, "content-length": String(raw.byteLength) };
    const res = await handleUpload(new Request(form.url, { method: "POST", headers, body: raw }), {
      getUser: async () => ({ id: s.a.user.id, displayName: "A", coupleSpaceId: s.a.space.id }), db, storage, limiter: new MemoryRateLimiter(30, 60_000),
    });
    return { status: res.status, media: (await res.json()).media };
  };

  it("stores the date, and nothing about the place", async () => {
    const { media } = await post({ takenAt: "2026-04-05T08:30:15" });
    expect(media.takenAt).toBe("2026-04-05T08:30:15.000Z");
    const { storageKey, thumbnailKey } = await db.mediaAsset.findUniqueOrThrow({ where: { id: media.id } });
    for (const key of [storageKey, thumbnailKey]) expect((await sharp(await storage.get(key) as Buffer).metadata()).exif).toBeUndefined();
  });

  it("does not lose a photo because of a wrong date", async () => {
    expect(await post({ takenAt: "2099-01-01T00:00:00" })).toMatchObject({ status: 201, media: { takenAt: null } });
    expect(await post({})).toMatchObject({ status: 201, media: { takenAt: null } });
  });

  it("gives a photo without a date the day of its memory, but believes the camera more", async () => {
    const upload = async (takenAt: Date | null) =>
      createMediaFor(db, storage, { coupleSpaceId: s.a.space.id, userId: s.a.user.id }, { tripId: s.a.trip.id, memoryId: s.a.memory.id, file: await makeJpeg(40, 30), takenAt });
    expect((await upload(null)).takenAt).toBe("2026-03-01T00:00:00.000Z");
    expect((await upload(new Date("2026-03-02T09:00:00Z"))).takenAt).toBe("2026-03-02T09:00:00.000Z");
  });
});

describe("the order", () => {
  it("is the order in which photos were taken; those without a date come first where the newest is first", async () => {
    const early = await row("2026-04-01T08:00:00", { createdAt: "2026-06-03T00:00:00Z" });
    const late = await row("2026-04-02T08:00:00", { createdAt: "2026-06-01T00:00:00Z" });
    const unknown = await row(null);
    const newestFirst = [unknown, late, early];
    expect((await listMediaFor(db, s.a.space.id)).items.map((m) => m.id)).toEqual(newestFirst);
    const media = (await getTripFor(db, s.a.space.id, s.a.trip.id))!.media;
    expect(media.map((m) => m.id)).toEqual(newestFirst);
    expect(media.toReversed().toSorted(byNewest)).toEqual(media); // the demo sorts the same way
    expect(media.toSorted(byOldest).map((m) => m.id)).toEqual([early, late, unknown]);
    expect(byDay(media).map(({ day, photos }) => [day, photos.length])).toEqual([[null, 1], ["2026-04-02", 1], ["2026-04-01", 1]]);
  });

  it("is oldest first in a memory, and the first one is its picture on the home page", async () => {
    const memoryId = s.a.memory.id;
    const unknown = await row(null, { memoryId, createdAt: "2026-01-01T00:00:00Z" });
    const second = await row("2026-03-01T11:00:00", { memoryId, createdAt: "2026-01-02T00:00:00Z" });
    const first = await row("2026-03-01T10:00:00", { memoryId, createdAt: "2026-01-03T00:00:00Z" });
    expect((await getMemoryFor(db, s.a.space.id, memoryId))!.media.map((m) => m.id)).toEqual([first, second, unknown]);
    const { memoryDay } = await getDashboardFor(db, s.a.space.id, "2027-03-01");
    expect(memoryDay?.memories[0].photo?.thumbUrl).toContain(first);
  });

  it("goes through all pages without losing or repeating a photo, whatever dates they have", async () => {
    const same = "2026-04-05T08:00:00";
    const dates = [...Array(PAGE_SIZE + 5).fill(null), ...Array(PAGE_SIZE + 5).fill(same), "2026-04-06T00:00:00", "2026-04-04T00:00:00"];
    for (const [i, date] of dates.entries()) await row(date, { createdAt: `2026-06-01T10:00:0${i % 3}Z` });
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await listMediaFor(db, s.a.space.id, { cursor });
      seen.push(...page.items.map((m) => m.id));
      cursor = page.nextCursor ?? undefined;
    } while (cursor && seen.length < 200);
    expect(seen).toHaveLength(dates.length);
    expect(new Set(seen).size).toBe(dates.length);
    const all = (await getTripFor(db, s.a.space.id, s.a.trip.id))!.media.map((m) => m.id);
    expect(seen).toEqual(all);
  });

  it("begins with nothing after a cursor of another book", async () => {
    await row(null);
    expect(await listMediaFor(db, s.a.space.id, { cursor: await row(null, { who: s.b }) })).toEqual({ items: [], nextCursor: null });
  });
});

describe("choosing the day", () => {
  it("sets it for several photos at once and keeps the time of the day", async () => {
    const [none, known] = [await row(null), await row("2026-04-05T21:45:10")];
    expect(await setPhotoDayFor(db, s.a.space.id, [none, known], new Date("2026-04-07T00:00:00Z"))).toBe(2);
    expect([await takenAt(none), await takenAt(known)]).toEqual(["2026-04-07T00:00:00", "2026-04-07T21:45:10"]);
    expect(await setPhotoDayFor(db, s.a.space.id, [known], null)).toBe(1);
    expect(await takenAt(known)).toBeNull();
  });

  it("SECURITY: changes nothing in another book", async () => {
    const [mine, theirs] = [await row(null), await row("2026-04-05T10:00:00", { who: s.b })];
    expect(await setPhotoDayFor(db, s.a.space.id, [mine, theirs], new Date("2026-04-07T00:00:00Z"))).toBe(1);
    expect(await setPhotoDayFor(db, s.a.space.id, [theirs], null)).toBe(0);
    expect(await takenAt(theirs)).toBe("2026-04-05T10:00:00");
  });

  it("checks the form", () => {
    const form = (day: string | null, ...photos: string[]) => {
      const data = new FormData();
      if (day !== null) data.set("day", day);
      photos.forEach((id) => data.append("photo", id));
      return parsePhotos(photoDaySchema, data);
    };
    expect(form("2026-04-05", "a", "b")).toEqual({ ok: true, data: { photo: ["a", "b"], day: new Date("2026-04-05T00:00:00Z") } });
    expect(form("", "a")).toMatchObject({ ok: true, data: { day: null } });
    expect(form("2026-04-05")).toMatchObject({ ok: false, state: { fieldErrors: { photo: "errors.noPhotoTicked" } } });
    for (const day of ["2999-01-01", "2026-02-31", "tomorrow"]) expect(form(day, "a")).toMatchObject({ ok: false, state: { fieldErrors: { day: "errors.photoDay" } } });
    expect(form(null, "a")).toMatchObject({ ok: false, state: { fieldErrors: { day: "errors.required" } } });
    expect(form("2026-04-05", "a' OR 1=1")).toMatchObject({ ok: false });
    expect(form("2026-04-05", ...Array(201).fill("a"))).toMatchObject({ ok: false });
  });
});
