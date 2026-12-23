// "Download everything": what is in the ZIP, what must never be in it, and what happens when
// something fails on the way.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CurrentUser } from "@/features/auth/dal";
import { createMediaFor } from "@/features/media/core";
import { createMemoryFor } from "@/features/memories/core";
import { bordersCookie, MAX_PHOTOS_IN_PART, partBordersFor, partQuery, PHOTOS_PER_PART, readBorders, readPart } from "@/features/privacy/export-parts";
import { safeName } from "@/features/privacy/file-names";
import { handleExport, type ExportDeps } from "@/features/privacy/http";
import { deleteMediaFor } from "@/features/media/core";
import { deleteTripFor, updateTripFor } from "@/features/trips/core";
import { DbRateLimiter } from "@/lib/security/shared-rate-limit";
import { addPartner, resetDb, seedTwoCouples, testDb } from "./support/db";
import { makeJpeg } from "./support/images";
import { TestStorage } from "./support/storage";
import { openZip } from "./support/zip";

const db = testDb();
let dir: string;
let storage: TestStorage;
let s: Awaited<ReturnType<typeof seedTwoCouples>>;
let user: CurrentUser | null;
let partner: { id: string };
let deps: ExportDeps;

beforeEach(async () => {
  await resetDb(db);
  s = await seedTwoCouples(db);
  partner = await addPartner(db, s.a.space.id, "Sam");
  dir = await mkdtemp(join(tmpdir(), "mt-export-"));
  storage = new TestStorage(dir);
  user = { id: s.a.user.id, displayName: "User A", coupleSpaceId: s.a.space.id };
  deps = { getUser: async () => user, getLocale: async () => "en", db, storage, limiter: (limit) => new DbRateLimiter(db, "export", limit, 60_000) };
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const upload = async (tripId = s.a.trip.id, memoryId: string | null = null, coupleSpaceId = s.a.space.id, userId = s.a.user.id) =>
  createMediaFor(db, storage, { coupleSpaceId, userId }, { tripId, memoryId, file: await makeJpeg(64, 48) });
const request = (query = "", origin: string | null = "http://app.test") =>
  handleExport(new Request(`http://app.test/api/export${query}`, { method: "POST", headers: { host: "app.test", ...(origin && { origin }) } }), deps);
/** The moment a photo was added, as it stands in its name. */
const added = ({ createdAt }: { createdAt: Date }) => createdAt.toISOString().slice(0, 23).replace("T", " ").replaceAll(":", ".");
const bytes = async (query = "") => Buffer.from(await (await request(query)).arrayBuffer());
const chat = (userId: string, content: string, role = "user") =>
  db.chatSession.create({ data: { coupleSpaceId: s.a.space.id, userId, memoryEnabled: false, messages: { create: { role, content } } } });

describe("what is in the ZIP", () => {
  it("holds everything that is ours: trips, places, memories with tags, and all photos as they are stored", async () => {
    await db.trip.update({ where: { id: s.a.trip.id }, data: { title: "Kyoto / Nara", startDate: new Date("2026-04-01"), endDate: new Date("2026-04-05") } });
    await upload(s.a.trip.id, s.a.memory.id);
    await upload();
    const res = await request();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/zip");
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="memory-trip-\d{4}-\d\d-\d\d\.zip"$/);
    expect(res.headers.get("cache-control")).toBe("no-store");

    const files = openZip(Buffer.from(await res.arrayBuffer()));
    const stored = await db.mediaAsset.findMany({ where: { coupleSpaceId: s.a.space.id }, orderBy: { createdAt: "asc" } });
    const photos = [`photos/01 Kyoto Nara/${added(stored[0])} Memory A.webp`, `photos/01 Kyoto Nara/${added(stored[1])}.webp`];
    expect([...files.keys()]).toEqual(["data.json", "memories.txt", ...photos, "README.txt"]);
    for (const [i, file] of photos.entries()) expect(files.get(file)!.equals((await storage.get(stored[i].storageKey))!)).toBe(true);

    const data = JSON.parse(files.get("data.json")!.toString());
    expect(data).toMatchObject({ book: "Space A", people: ["User A", "Sam"] });
    expect(data.trips).toEqual([{
      title: "Kyoto / Nara", description: null, startDate: "2026-04-01", endDate: "2026-04-05",
      places: [{ name: "Place A", address: null, note: null, latitude: null, longitude: null }],
      memories: [{ title: "Memory A", content: "text", happenedAt: "2026-03-01T10:00", mood: null, tags: ["food"], photos: [photos[0]] }],
      photos: photos.map((file, i) => ({ file, addedAt: stored[i].createdAt.toISOString(), width: 64, height: 48 })),
    }]);
    const text = files.get("memories.txt")!.toString();
    for (const part of ["Kyoto / Nara", "Place A", "Memory A", "food", photos[0]]) expect(text).toContain(part);
  });

  it("is written in the person's language, readable as Thai everywhere", async () => {
    deps.getLocale = async () => "th";
    const readme = openZip(await bytes()).get("README.txt")!;
    expect(readme.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf])); // the UTF-8 mark
    expect(readme.toString()).toContain("ดาวน์โหลดให้ User A");
    expect(readme.toString()).toContain("ด้านยาวไม่เกิน 2048 พิกเซล");
  });

  it("works for an empty book", async () => {
    await db.trip.deleteMany({ where: { coupleSpaceId: s.a.space.id } });
    expect([...openZip(await bytes()).keys()]).toEqual(["data.json", "memories.txt", "README.txt"]);
  });

  it("gives odd titles a safe and unique name", async () => {
    const titles = ["../../etc/passwd", "..", "CON", "a/b\\c:d*e?f\"g<h>i|j", "  ", "same", "same", "ทริปฮอกไกโดหน้าหนาว ❄️", "\u202Egnp.exe\n\u0007", "x".repeat(120)];
    await db.trip.deleteMany({ where: { coupleSpaceId: s.a.space.id } });
    for (const title of titles) await upload((await db.trip.create({ data: { coupleSpaceId: s.a.space.id, title } })).id);
    const names = [...openZip(await bytes()).keys()].filter((name) => name.startsWith("photos/"));
    expect(names).toHaveLength(titles.length);
    for (const name of names) {
      expect(name).toMatch(/^photos\/\d\d( [^/\\:*?"<>|\p{C}]*[^ .])?\/[\d-]{10} [\d.]{12}\.webp$/u);
      expect(name).not.toContain("..");
    }
    expect(names.some((name) => name.startsWith("photos/08 ทริปฮอกไกโดหน้าหนาว ❄️/"))).toBe(true);
  });
});

describe("SECURITY: what must never be in the ZIP", () => {
  it("nothing of the partner's chat and permissions, not even that they exist", async () => {
    await Promise.all([chat(user!.id, "my own words"), chat(partner.id, "SECRET of the partner")]);
    const secret = (await createMemoryFor(db, s.a.space.id, s.a.trip.id, { title: "Allowed by Sam", content: "c", happenedAt: new Date(0), mood: null, tags: [] }))!;
    await db.aiMemory.createMany({ data: [{ userId: partner.id, memoryEntryId: secret }, { userId: user!.id, memoryEntryId: s.a.memory.id }] });
    const mine = openZip(await bytes());
    expect(Buffer.concat([...mine.values()]).toString()).not.toContain("SECRET");
    expect(JSON.parse(mine.get("data.json")!.toString()).onlyYours).toMatchObject({
      chat: [{ from: "you", text: "my own words" }],
      chatbot: { mayUseMemories: false, memories: [{ trip: "Trip A", title: "Memory A" }] },
    });

    // Apart from the time, the ZIP is the same whether or not the partner has a chat and permissions.
    const texts = async () => {
      const files = openZip(await bytes());
      return [...files].map(([name, content]) => name + content.toString().replace(/"exportedAt": .*/, ""));
    };
    const before = await texts();
    await db.chatSession.deleteMany({ where: { userId: partner.id } });
    await db.aiMemory.deleteMany({ where: { userId: partner.id } });
    expect(await texts()).toEqual(before);
  });

  it("no ids, no storage keys, and nothing of another book", async () => {
    const photo = await upload();
    await upload(s.b.trip.id, null, s.b.space.id, s.b.user.id);
    const all = (await bytes()).toString("latin1");
    const row = await db.mediaAsset.findUniqueOrThrow({ where: { id: photo.id } });
    for (const internal of [row.storageKey, row.thumbnailKey, row.id, s.a.space.id, s.a.trip.id, s.a.memory.id, user!.id, partner.id]) {
      expect(all).not.toContain(internal);
    }
    for (const foreign of ["Trip B", "Place B", "Memory B", "User B", "Space B"]) expect(all).not.toContain(foreign);
    expect([...openZip(Buffer.from(all, "latin1")).keys()].filter((name) => name.startsWith("photos/"))).toHaveLength(1);
  });
});

describe("when something fails", () => {
  it("a photo that is missing in the storage is named in the README, the rest is complete", async () => {
    const [gone] = [await upload(), await upload()];
    const row = await db.mediaAsset.findUniqueOrThrow({ where: { id: gone.id } });
    await storage.delete(row.storageKey);
    const files = openZip(await bytes());
    expect([...files.keys()].filter((name) => name.startsWith("photos/"))).toHaveLength(1);
    expect(files.get("README.txt")!.toString()).toMatch(new RegExp(`missing here:\nphotos/01 Trip A/${added(row)}\\.webp\n$`));
  });

  it("a storage that fails in the middle breaks the download, it never looks complete", async () => {
    await Promise.all([upload(), upload(), upload()]);
    let reads = 0;
    storage.failing = (action) => action === "get" && ++reads > 1;
    const reader = (await request()).body!.getReader();
    const chunks: Uint8Array[] = [];
    const readAll = async () => {
      for (let r = await reader.read(); !r.done; r = await reader.read()) chunks.push(r.value);
    };
    await expect(readAll()).rejects.toThrow("storage is down");
    const partial = Buffer.concat(chunks);
    expect(partial.includes("photos/01 Trip A/")).toBe(true);
    expect(() => openZip(partial)).toThrow("not a complete ZIP");
  });

  it("a database that fails sends the person back with a message", async () => {
    deps.db = db.$extends({ query: { trip: { findMany: () => { throw new Error("database is down"); } } } }) as unknown as typeof db;
    const res = await request();
    expect([res.status, res.headers.get("location")]).toEqual([303, "/settings?data=failed#your-data"]);
  });
});

describe("a book with more photos than one download can carry", () => {
  const START = Date.UTC(2026, 0, 1);
  const addPhotos = (tripId: string, count: number, from: number, name: string) =>
    db.mediaAsset.createMany({
      data: Array.from({ length: count }, (_, i) => ({
        coupleSpaceId: s.a.space.id, tripId, uploadedById: s.a.user.id, storageKey: `${name}/${i}`, thumbnailKey: `${name}/${i}t`,
        mimeType: "image/webp", sizeBytes: 1, width: 1, height: 1, createdAt: new Date(from + i * 1000),
      })),
    });
  const borders = () => partBordersFor(db, s.a.space.id);
  /** Downloads one part, and returns the names of the photos in it with what is in them: their storage key. */
  const part = async (from: number[], number: number) => {
    const files = [...openZip(await bytes(`?${partQuery(from, number)}`))];
    return new Map(files.filter(([name]) => name.startsWith("photos/")).map(([name, content]) => [name, content.toString()]));
  };
  /** Unpacks parts into one folder: a file with the same name replaces the one before. */
  const unpacked = (...parts: Map<string, string>[]) => new Set(new Map(parts.flatMap((files) => [...files])).values());
  const keysInBook = async () => (await db.mediaAsset.findMany({ where: { coupleSpaceId: s.a.space.id } })).map((row) => row.storageKey);
  let later: { id: string };

  // 700 photos: "Osaka" (400), then "Kyoto" (300), added in this order and with the dates in this order.
  beforeEach(async () => {
    storage.get = async (key) => Buffer.from(key);
    await db.trip.update({ where: { id: s.a.trip.id }, data: { title: "Osaka", startDate: new Date("2025-01-01") } });
    later = await db.trip.create({ data: { coupleSpaceId: s.a.space.id, title: "Kyoto", startDate: new Date("2025-06-01") } });
    await addPhotos(s.a.trip.id, 400, START, "osaka");
    await addPhotos(later.id, 300, START + 3600_000, "kyoto");
  });

  it("comes in parts that together hold every photo once", async () => {
    const page = await borders();
    expect(page).toEqual([START + 3600_000 + 100_000]); // the 501st photo
    const [first, second] = [await part(page, 1), await part(page, 2)];
    expect([first.size, second.size]).toEqual([PHOTOS_PER_PART, 200]);
    expect(unpacked(first, second)).toEqual(new Set(await keysInBook()));
    const files = openZip(await bytes(`?${partQuery(page, 2)}`));
    expect(files.get("README-part-2-of-2.txt")!.toString()).toContain("part 2 of 2");
    expect((await request(`?${partQuery(page, 2)}`)).headers.get("content-disposition")).toContain("-part-2-of-2.zip");
  });

  const changes: [string, () => Promise<unknown>][] = [
    ["the date of a trip is corrected", () => updateTripFor(db, s.a.space.id, later.id, { title: "Kyoto", description: null, startDate: new Date("2024-06-01"), endDate: null })],
    ["a trip gets a new name", () => updateTripFor(db, s.a.space.id, later.id, { title: "Nara", description: null, startDate: null, endDate: null })],
    ["a photo of the first part is deleted", async () => {
      const first = await db.mediaAsset.findFirstOrThrow({ where: { storageKey: "osaka/0" } });
      await deleteMediaFor(db, { coupleSpaceId: s.a.space.id, userId: partner.id }, first.id);
    }],
    ["the photo at the border is deleted", async () => {
      const atBorder = await db.mediaAsset.findFirstOrThrow({ where: { storageKey: "kyoto/100" } });
      await deleteMediaFor(db, { coupleSpaceId: s.a.space.id, userId: partner.id }, atBorder.id);
    }],
    ["the first trip is deleted, with 400 photos", () => deleteTripFor(db, { coupleSpaceId: s.a.space.id, userId: partner.id }, s.a.trip.id)],
    ["a photo is added", () => addPhotos(s.a.trip.id, 1, Date.now(), "new")],
  ];
  it.each(changes)("no photo is lost when, between two parts, %s", async (_, change) => {
    const page = await borders();
    const first = await part(page, 1);
    await change();
    const second = await part(page, 2);
    const have = unpacked(first, second);
    expect((await keysInBook()).filter((key) => !have.has(key))).toEqual([]);
    expect(second.size).toBeGreaterThan(0);
  });

  it("the parts stay the same for a day, also when the page is opened again between two of them", async () => {
    const page = await borders();
    const cookie = (await request(`?${partQuery(page, 1)}`)).headers.get("set-cookie")!;
    expect(cookie).toMatch(/^export-parts=[\d.]+; Path=\/settings; Max-Age=86400; HttpOnly; SameSite=Lax$/);
    expect(readBorders(cookie.match(/=([^;]*)/)![1])).toEqual(page);
    expect(bordersCookie("1", true)).toContain("; Secure");
    const small = await request("?part=1&borders="); // one part, too large here
    expect(small.headers.get("set-cookie")).toMatch(/^export-parts=; Path=\/settings; Max-Age=0;/);
  });

  it("two photos of the same moment never share a name, and are never cut apart", async () => {
    await db.mediaAsset.updateMany({ where: { storageKey: { in: ["kyoto/98", "kyoto/99", "kyoto/100"] } }, data: { createdAt: new Date(START + 3600_000 + 100_000) } });
    const page = await borders();
    const [first, second] = [await part(page, 1), await part(page, 2)];
    expect([first.size, second.size]).toEqual([498, 202]);
    expect(unpacked(first, second).size).toBe(700);
  });

  it("asks to look again when many photos were added since the page was opened", async () => {
    const page = await borders();
    await addPhotos(s.a.trip.id, MAX_PHOTOS_IN_PART - 200 + 1, Date.now(), "new");
    const res = await request(`?${partQuery(page, 2)}`);
    expect([res.status, res.headers.get("location")]).toEqual([303, "/settings?data=changed#your-data"]);
  });

  it("the whole book can be downloaded five times an hour, however many parts it has", async () => {
    const page = await borders();
    for (let i = 0; i < 10; i++) expect((await request(`?${partQuery(page, (i % 2) + 1)}`)).status).toBe(200);
    expect((await request(`?${partQuery(page, 1)}`)).headers.get("location")).toBe("/settings?data=too-many#your-data");
  });

  it("borders in the address choose a time, never whose photos", async () => {
    await upload(s.b.trip.id, null, s.b.space.id, s.b.user.id);
    const res = await request("?part=2&borders=1"); // all 700 at once
    expect(res.headers.get("location")).toBe("/settings?data=changed#your-data");
    const kyoto = await part([1, START + 3600_000], 3);
    expect(new Set([...kyoto.values()].map((key) => key.split("/")[0]))).toEqual(new Set(["kyoto"]));
  });
});

describe("readPart", () => {
  it("knows the first, a middle and the last part", () => {
    expect(readPart(new URLSearchParams())).toEqual({ number: 1, parts: 1, from: -Infinity, to: Infinity });
    const read = (number: number) => readPart(new URLSearchParams(partQuery([10, 20], number)));
    expect([read(1), read(2), read(3)]).toEqual([
      { number: 1, parts: 3, from: -Infinity, to: 10 },
      { number: 2, parts: 3, from: 10, to: 20 },
      { number: 3, parts: 3, from: 20, to: Infinity },
    ]);
  });
  it.each(["part=0", "part=2", "part=1.5", "part=x", "part=-1", "part=1&borders=x", "part=1&borders=1,,2", "part=1&borders=20.10", "part=1&borders=10.10", "part=1&borders=1,5", "part=1&borders=-5"])("refuses %s", async (query) => {
    expect(readPart(new URLSearchParams(query))).toBeNull();
    const res = await request(`?${query}`);
    expect([res.status, res.headers.get("location")]).toEqual([303, "/settings?data=changed#your-data"]);
    expect(await db.auditLog.count()).toBe(0);
  });
});

describe("who may download, and how often", () => {
  it("nobody from another site, and nobody without a session", async () => {
    expect((await request("", "https://evil.example")).status).toBe(403);
    expect((await request("", null)).status).toBe(403);
    user = null;
    const res = await request();
    expect([res.status, res.headers.get("location")]).toEqual([303, "/login"]);
  });

  it("five times an hour, counted per person", async () => {
    for (let i = 0; i < 5; i++) expect((await request()).status).toBe(200);
    const res = await request();
    expect([res.status, res.headers.get("location")]).toEqual([303, "/settings?data=too-many#your-data"]);
    user = { id: partner.id, displayName: "Sam", coupleSpaceId: s.a.space.id };
    expect((await request()).status).toBe(200);
  });

  it("leaves one line in the log", async () => {
    await bytes();
    expect(await db.auditLog.findMany({ select: { action: true, userId: true, resourceId: true } })).toEqual([
      { action: "data.export", userId: user!.id, resourceId: null },
    ]);
  });
});

describe("safeName", () => {
  it("never cuts a Thai letter from its vowel and tone mark, or an emoji in half", () => {
    const thai = safeName("01", `${"ก".repeat(59)}กี่`);
    expect(thai).toBe(`01 ${"ก".repeat(59)}`);
    expect(safeName("01", `${"a".repeat(59)}😀`)).toBe(`01 ${"a".repeat(59)}`);
    expect(Buffer.byteLength(safeName("2026-12-23 17.13.57.123-10", "ก".repeat(200)))).toBeLessThan(255);
  });
});
