// "Download everything": what is in the ZIP, what must never be in it, and what happens when
// something fails on the way.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CurrentUser } from "@/features/auth/dal";
import { createMediaFor } from "@/features/media/core";
import { createMemoryFor } from "@/features/memories/core";
import { PHOTOS_PER_PART } from "@/features/privacy/export-data";
import { numberedName } from "@/features/privacy/file-names";
import { handleExport, type ExportDeps } from "@/features/privacy/http";
import { MemoryRateLimiter } from "@/lib/security/rate-limit";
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
  deps = { getUser: async () => user, getLocale: async () => "en", db, storage, limiter: new MemoryRateLimiter(5, 60_000) };
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const upload = async (tripId = s.a.trip.id, memoryId: string | null = null, coupleSpaceId = s.a.space.id, userId = s.a.user.id) =>
  createMediaFor(db, storage, { coupleSpaceId, userId }, { tripId, memoryId, file: await makeJpeg(64, 48) });
const request = (query = "", origin: string | null = "http://app.test") =>
  handleExport(new Request(`http://app.test/api/export${query}`, { method: "POST", headers: { host: "app.test", ...(origin && { origin }) } }), deps);
const bytes = async (query = "") => Buffer.from(await (await request(query)).arrayBuffer());
const chat = (userId: string, content: string, role = "user") =>
  db.chatSession.create({ data: { coupleSpaceId: s.a.space.id, userId, memoryEnabled: false, messages: { create: { role, content } } } });

describe("what is in the ZIP", () => {
  it("holds everything that is ours: trips, places, memories with tags, and all photos in full size", async () => {
    await db.trip.update({ where: { id: s.a.trip.id }, data: { title: "Kyoto / Nara", startDate: new Date("2026-04-01"), endDate: new Date("2026-04-05") } });
    await upload(s.a.trip.id, s.a.memory.id);
    await upload();
    const res = await request();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/zip");
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="memory-trip-\d{4}-\d\d-\d\d\.zip"$/);
    expect(res.headers.get("cache-control")).toBe("no-store");

    const files = openZip(Buffer.from(await res.arrayBuffer()));
    const photos = ["photos/01 Kyoto Nara/001 Memory A.webp", "photos/01 Kyoto Nara/002.webp"];
    expect([...files.keys()]).toEqual(["data.json", "memories.txt", ...photos, "README.txt"]);
    const stored = await db.mediaAsset.findMany({ where: { coupleSpaceId: s.a.space.id }, orderBy: { createdAt: "asc" } });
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
      expect(name).toMatch(/^photos\/\d\d( [^/\\:*?"<>|\p{C}]*[^ .])?\/001\.webp$/u);
      expect(name).not.toContain("..");
    }
    expect(names).toContain("photos/08 ทริปฮอกไกโดหน้าหนาว ❄️/001.webp");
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
    const { storageKey } = await db.mediaAsset.findUniqueOrThrow({ where: { id: gone.id } });
    await storage.delete(storageKey);
    const files = openZip(await bytes());
    expect([...files.keys()].filter((name) => name.startsWith("photos/"))).toEqual(["photos/01 Trip A/002.webp"]);
    expect(files.get("README.txt")!.toString()).toMatch(/missing here:\nphotos\/01 Trip A\/001\.webp\n$/);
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
    expect(partial.includes("photos/01 Trip A/001.webp")).toBe(true);
    expect(() => openZip(partial)).toThrow("not a complete ZIP");
  });

  it("a database that fails sends the person back with a message", async () => {
    deps.db = db.$extends({ query: { trip: { findMany: () => { throw new Error("database is down"); } } } }) as unknown as typeof db;
    const res = await request();
    expect([res.status, res.headers.get("location")]).toEqual([303, "/settings?data=failed#your-data"]);
  });
});

describe("a book with more photos than one download can carry", () => {
  it("comes in parts that together hold every photo once, under the same names", async () => {
    await upload();
    const row = await db.mediaAsset.findFirstOrThrow();
    const later = Array.from({ length: PHOTOS_PER_PART + 1 }, (_, i) => ({
      ...row, id: undefined, storageKey: `x/${i}.webp`, thumbnailKey: `x/${i}-thumb.webp`, createdAt: new Date(row.createdAt.getTime() + i + 1),
    }));
    await db.mediaAsset.createMany({ data: later });
    storage.get = async (key) => Buffer.from(key);
    const parts = [openZip(await bytes("?part=1")), openZip(await bytes("?part=2"))];
    const photos = parts.map((files) => [...files.keys()].filter((name) => name.startsWith("photos/")));
    expect(photos.map((names) => names.length)).toEqual([PHOTOS_PER_PART, 2]);
    expect(new Set(photos.flat()).size).toBe(PHOTOS_PER_PART + 2);
    expect(photos[1]).toEqual(["photos/01 Trip A/501.webp", "photos/01 Trip A/502.webp"]);
    expect(parts[1].get("README.txt")!.toString()).toContain("part 2 of 2");
    expect((await request("?part=2")).headers.get("content-disposition")).toContain("-part-2-of-2.zip");
  });

  it.each(["0", "2", "1.5", "x", "-1"])("a part that does not exist (%s) is refused", async (part) => {
    const res = await request(`?part=${part}`);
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

describe("numberedName", () => {
  it("never cuts a Thai letter from its vowel and tone mark, or an emoji in half", () => {
    const thai = numberedName(1, 2, `${"ก".repeat(59)}กี่`);
    expect(thai).toBe(`01 ${"ก".repeat(59)}`);
    expect(numberedName(1, 2, `${"a".repeat(59)}😀`)).toBe(`01 ${"a".repeat(59)}`);
    expect(Buffer.byteLength(numberedName(999, 3, "ก".repeat(200)))).toBeLessThan(255);
  });
});
