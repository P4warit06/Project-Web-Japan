// "Download everything": what is in the ZIP, what must never be in it, and what happens when
// something fails on the way.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { formatLongDay } from "@/components/format";
import type { CurrentUser } from "@/features/auth/dal";
import { addTicketFor, createBookingFor } from "@/features/bookings/core";
import type { BookingInput } from "@/features/bookings/types";
import { createMediaFor } from "@/features/media/core";
import { createMemoryFor } from "@/features/memories/core";
import { blocksFor, PHOTOS_PER_PART } from "@/features/privacy/export-parts";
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
const flight: BookingInput = { kind: "flight", title: "To Osaka", day: "2026-03-31", startsAt: 1410, endDay: "2026-04-01", endsAt: 445, number: "QX7T2M", address: null, note: null };
/** With as many pictures of its ticket. */
const book = async (input: Partial<BookingInput> = {}, tickets = 0, tripId = s.a.trip.id, coupleSpaceId = s.a.space.id, userId = s.a.user.id) => {
  const { id: bookingId } = (await createBookingFor(db, coupleSpaceId, tripId, { ...flight, ...input })) as { id: string };
  for (let i = 0; i < tickets; i++) await addTicketFor(db, storage, { coupleSpaceId, userId }, { bookingId, file: await makeJpeg(64, 48) });
};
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
      plan: [], bookings: [], packing: [], budget: { bahtPer100Yen: null, items: [], paybacks: [] },
      memories: [{ title: "Memory A", content: "text", happenedAt: "2026-03-01T10:00", mood: null, tags: ["food"], writtenBy: null, sides: [], photos: [photos[0]] }],
      photos: photos.map((file, i) => ({ file, takenAt: i === 0 ? "2026-03-01" : null, addedAt: stored[i].createdAt.toISOString(), width: 64, height: 48, lovedBy: [] })),
    }]);
    expect(data.wishes).toEqual([]);
    const text = files.get("memories.txt")!.toString();
    for (const heading of ["Wish list", "Photos with a heart"]) expect(text).not.toContain(heading); // not without anything below it
    for (const part of ["Kyoto / Nara", "Place A", "Memory A", "food", photos[0]]) expect(text).toContain(part);
  });

  it("holds the plan, the packing list and the budget, with the names but without ids", async () => {
    const tripId = s.a.trip.id;
    await db.trip.update({ where: { id: tripId }, data: { satangPer100Yen: 2145 } });
    await db.planItem.createMany({
      data: [
        { tripId, title: "Buy a rail pass" },
        { tripId, title: "Walk", day: new Date("2026-04-01") },
        { tripId, title: "Ramen", day: new Date("2026-04-01"), startsAt: 19 * 60 + 5, note: "cash only", placeId: s.a.place.id },
      ],
    });
    await db.packingItem.createMany({ data: [{ tripId, name: "Passport", packed: true }, { tripId, name: "Camera", carrierId: partner.id }] });
    await db.budgetItem.createMany({
      data: [
        { tripId, name: "Hotel", category: "stay", currency: "JPY", planned: 24000, paidForId: partner.id },
        { tripId, name: "Flight", category: "travel", currency: "THB", planned: 1_250_050, spent: 1_199_900, paidById: s.a.user.id },
      ],
    });
    await db.payback.createMany({
      data: [{ tripId, fromId: partner.id, currency: "THB", amount: 500_050 }, { tripId, fromId: s.a.user.id, currency: "JPY", amount: 300 }],
    });
    const files = openZip(await bytes());
    const trip = JSON.parse(files.get("data.json")!.toString()).trips[0];
    expect(trip.plan).toEqual([
      { day: "2026-04-01", time: "19:05", title: "Ramen", note: "cash only", place: "Place A" },
      { day: "2026-04-01", time: null, title: "Walk", note: null, place: null }, // without a time: last, as on the page
      { day: null, time: null, title: "Buy a rail pass", note: null, place: null },
    ]);
    expect(trip.packing).toEqual([{ name: "Passport", carriedBy: null, packed: true }, { name: "Camera", carriedBy: "Sam", packed: false }]);
    expect(trip.budget).toEqual({
      bahtPer100Yen: 21.45,
      items: [
        { name: "Hotel", category: "stay", currency: "JPY", planned: 24000, spent: null, paidBy: null, paidFor: "Sam" },
        { name: "Flight", category: "travel", currency: "THB", planned: 12500.5, spent: 11999, paidBy: "User A", paidFor: null },
      ],
      paybacks: [{ from: "Sam", to: "User A", currency: "THB", amount: 5000.5 }, { from: "User A", to: "Sam", currency: "JPY", amount: 300 }],
    });
    const text = files.get("memories.txt")!.toString();
    expect(text).toContain("Day by day\n- 1 Apr 2026 19:05: Ramen, Place A, cash only\n- 1 Apr 2026: Walk\n- No day yet: Buy a rail pass");
    expect(text).toContain("Packing\n- Passport, packed\n- Camera, Sam");
    expect(text).toContain([
      "Budget",
      "- Hotel, Hotels, planned ¥24,000, For Sam",
      "- Flight, Getting there and around, planned ฿12,500.50, spent ฿11,999, User A paid",
      "- Sam gave User A ฿5,000.50",
      "- User A gave Sam ¥300",
      "- 100 yen = ฿21.45",
    ].join("\n"));
  });

  it("holds the wish list: who added a place and who wants to go", async () => {
    const [me, both] = [s.a.user.id, [s.a.user.id, partner.id]];
    const wish = (name: string, addedById: string | null, hearts: string[], more = {}) =>
      db.wish.create({ data: { coupleSpaceId: s.a.space.id, name, addedById, hearts: { create: hearts.map((userId) => ({ userId })) }, ...more } });
    await wish("Teshima", partner.id, both, { address: "Kagawa", note: "book before", latitude: 34.4, longitude: 134.1 });
    await wish("Arita", me, []);
    await wish("Nara", null, [me]);
    await db.wish.create({ data: { coupleSpaceId: s.b.space.id, name: "Not ours" } });
    const files = openZip(await bytes());
    expect(JSON.parse(files.get("data.json")!.toString()).wishes).toEqual([
      { name: "Teshima", address: "Kagawa", note: "book before", latitude: 34.4, longitude: 134.1, addedBy: "Sam", wantedBy: ["User A", "Sam"] },
      { name: "Arita", address: null, note: null, latitude: null, longitude: null, addedBy: "User A", wantedBy: [] },
      { name: "Nara", address: null, note: null, latitude: null, longitude: null, addedBy: null, wantedBy: ["User A"] },
    ]);
    const text = files.get("memories.txt")!.toString();
    expect(text).toMatch(/={40}\nWish list\n\n- Teshima, Kagawa, book before ❤ User A, Sam\n- Arita\n- Nara ❤ User A\n$/);
    expect(text).not.toContain("Not ours");
  });

  it("says who loves which photo", async () => {
    const photos = [await upload(), await upload(), await upload()];
    await db.photoHeart.createMany({ data: [{ mediaId: photos[0].id, userId: partner.id }, ...[user!.id, partner.id].map((userId) => ({ mediaId: photos[2].id, userId }))] });
    const files = openZip(await bytes());
    const [trip] = JSON.parse(files.get("data.json")!.toString()).trips;
    expect(trip.photos.map((photo: { lovedBy: string[] }) => photo.lovedBy)).toEqual([["Sam"], [], ["User A", "Sam"]]);
    const [first, , third] = trip.photos.map((photo: { file: string }) => photo.file);
    expect(files.get("memories.txt")!.toString()).toContain(`\n\nPhotos with a heart\n- ${first} ❤ Sam\n- ${third} ❤ User A, Sam\n`);
  });

  it("holds the bookings in a file of their own, and the pictures of their tickets as they are stored", async () => {
    await db.trip.update({ where: { id: s.a.trip.id }, data: { title: "Kansai" } });
    await book({ kind: "hotel", title: "Hotel", day: "2026-04-01", startsAt: null, endsAt: null, endDay: "2026-04-04", number: null, address: "Kyoto", note: "late\narrival" });
    await book({ kind: "other", title: "Car", day: "2026-04-02", startsAt: null, endDay: null, endsAt: 1080, number: null });
    await book({}, 2);
    await upload();
    const files = openZip(await bytes());
    const tickets = (await db.ticket.findMany({ orderBy: { createdAt: "asc" } })).map((row) => ({ ...row, name: `tickets/01 Kansai/${added(row)} To Osaka.webp` }));
    expect([...files.keys()]).toEqual(["data.json", "memories.txt", "bookings.txt", expect.stringMatching(/^photos/), tickets[0].name, tickets[1].name, "README.txt"]);
    for (const { name, storageKey } of tickets) expect(files.get(name)!.equals((await storage.get(storageKey))!)).toBe(true);

    expect(JSON.parse(files.get("data.json")!.toString()).trips[0].bookings).toEqual([
      { kind: "flight", title: "To Osaka", day: "2026-03-31", time: "23:30", endDay: "2026-04-01", endTime: "07:25", number: "QX7T2M", address: null, note: null, tickets: tickets.map(({ name }) => name) },
      { kind: "hotel", title: "Hotel", day: "2026-04-01", time: null, endDay: "2026-04-04", endTime: null, number: null, address: "Kyoto", note: "late\narrival", tickets: [] },
      { kind: "other", title: "Car", day: "2026-04-02", time: null, endDay: null, endTime: "18:00", number: null, address: null, note: null, tickets: [] },
    ]);
    expect(files.get("bookings.txt")!.toString()).toBe(`\uFEFF${[
      `${"=".repeat(40)}\nKansai`,
      `Flight: To Osaka\nDeparture: 31 Mar 2026 23:30\nArrival: 1 Apr 2026 07:25\nBooking number: QX7T2M\nPictures of the ticket: ${tickets[0].name}, ${tickets[1].name}`,
      "Hotel: Hotel\nCheck-in: 1 Apr 2026\nCheck-out: 4 Apr 2026\nKyoto\nlate\narrival",
      "Booking: Car\nStart: 2 Apr 2026\nEnd: 2 Apr 2026 18:00",
    ].join("\n\n")}\n`);
    for (const shared of ["memories.txt", "README.txt"]) expect(files.get(shared)!.toString()).not.toMatch(/QX7T2M|To Osaka/);
  });

  it("holds the letters I wrote and those I have opened, also in a file of their own", async () => {
    const letter = (authorId: string | null, recipientId: string | null, content: string, day: string, opened = false) =>
      db.letter.create({
        data: {
          coupleSpaceId: s.a.space.id, authorId, recipientId, content, writtenOn: new Date("2026-12-31"), opensOn: new Date(day),
          opensAt: new Date(day), openedAt: opened ? new Date(day) : null,
        },
      });
    await letter(user!.id, partner.id, "Wait for it.", "2099-02-14");
    await letter(partner.id, user!.id, "Happy birthday!\nYours", "2027-01-05", true);
    await letter(user!.id, null, "You had left.", "2027-01-06");
    const files = openZip(await bytes());
    expect([...files.keys()]).toEqual(["data.json", "memories.txt", "letters.txt", "README.txt"]);
    const sent = { from: "User A", writtenOn: "2026-12-31", opened: false };
    expect(JSON.parse(files.get("data.json")!.toString()).onlyYours.letters).toEqual([
      { from: "Sam", to: "User A", writtenOn: "2026-12-31", opensOn: "2027-01-05", opened: true, text: "Happy birthday!\nYours" },
      { ...sent, to: null, opensOn: "2027-01-06", text: "You had left." },
      { ...sent, to: "Sam", opensOn: "2099-02-14", text: "Wait for it." },
    ]);
    const line = "=".repeat(40);
    const day = (iso: string) => formatLongDay(iso, "en");
    const written = `Written on ${day("2026-12-31")}`;
    expect(files.get("letters.txt")!.toString()).toBe(`\uFEFF${[
      `${line}\nA letter from Sam\n${written}\nFor ${day("2027-01-05")}`, "Happy birthday!\nYours",
      `${line}\nA letter that nobody will open\n${written}\nFor ${day("2027-01-06")}`, "You had left.",
      `${line}\nA letter to Sam\n${written}\nOpens on ${day("2099-02-14")}`, "Wait for it.",
    ].join("\n\n")}\n`);
    for (const shared of ["memories.txt", "README.txt"]) expect(files.get(shared)!.toString()).not.toMatch(/Wait for it|Happy birthday/);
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
  it("nothing of the partner's chat, permissions and closed letters, not even that they exist", async () => {
    await Promise.all([chat(user!.id, "my own words"), chat(partner.id, "SECRET of the partner")]);
    const day = new Date("2020-01-01"); // it could be opened long since
    await db.letter.create({
      data: { coupleSpaceId: s.a.space.id, authorId: partner.id, recipientId: user!.id, content: "SECRET letter", writtenOn: day, opensOn: day, opensAt: day },
    });
    const secret = (await createMemoryFor(db, { coupleSpaceId: s.a.space.id, userId: user!.id }, s.a.trip.id, { title: "Allowed by Sam", content: "c", happenedAt: new Date(0), mood: null, tags: [] }))!;
    await db.aiMemory.createMany({ data: [{ userId: partner.id, memoryEntryId: secret }, { userId: user!.id, memoryEntryId: s.a.memory.id }] });
    const mine = openZip(await bytes());
    expect(Buffer.concat([...mine.values()]).toString()).not.toContain("SECRET");
    expect(JSON.parse(mine.get("data.json")!.toString()).onlyYours).toMatchObject({
      chat: [{ from: "you", text: "my own words" }],
      chatbot: { mayUseMemories: false, memories: [{ trip: "Trip A", title: "Memory A" }] },
      letters: [],
    });

    // Apart from the time, the ZIP is the same whether or not the partner has any of it.
    const texts = async () => {
      const files = openZip(await bytes());
      return [...files].map(([name, content]) => name + content.toString().replace(/"exportedAt": .*/, ""));
    };
    const before = await texts();
    await db.chatSession.deleteMany({ where: { userId: partner.id } });
    await db.aiMemory.deleteMany({ where: { userId: partner.id } });
    await db.letter.deleteMany();
    expect(await texts()).toEqual(before);
  });

  it("no ids, no storage keys, and nothing of another book", async () => {
    const photo = await upload();
    await upload(s.b.trip.id, null, s.b.space.id, s.b.user.id);
    await book({}, 1);
    await book({ title: "Flight B", number: "NUMBER B" }, 1, s.b.trip.id, s.b.space.id, s.b.user.id);
    const all = (await bytes()).toString("latin1");
    const row = await db.mediaAsset.findUniqueOrThrow({ where: { id: photo.id } });
    const ticket = await db.ticket.findFirstOrThrow({ where: { coupleSpaceId: s.a.space.id } });
    for (const internal of [row.storageKey, row.thumbnailKey, row.id, ticket.storageKey, ticket.thumbnailKey, ticket.id, ticket.bookingId, s.a.space.id, s.a.trip.id, s.a.memory.id, user!.id, partner.id]) {
      expect(all).not.toContain(internal);
    }
    for (const foreign of ["Trip B", "Place B", "Memory B", "User B", "Space B", "Flight B", "NUMBER B"]) expect(all).not.toContain(foreign);
    const pictures = [...openZip(Buffer.from(all, "latin1")).keys()].filter((name) => name.endsWith(".webp"));
    expect(pictures.map((name) => name.split("/")[0])).toEqual(["photos", "tickets"]);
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
  const blocks = () => blocksFor(db, s.a.space.id);
  /** Downloads one part, and returns the names of the photos in it with what is in them: their storage key. */
  const part = async (block: number) => {
    const files = [...openZip(await bytes(`?block=${block}`))];
    return new Map(files.filter(([name]) => name.startsWith("photos/")).map(([name, content]) => [name, content.toString()]));
  };
  /** Unpacks parts into one folder: a file with the same name replaces the one before. */
  const unpacked = (...parts: Map<string, string>[]) => new Set(new Map(parts.flatMap((files) => [...files])).values());
  const keysInBook = async () => (await db.mediaAsset.findMany({ where: { coupleSpaceId: s.a.space.id } })).map((row) => row.storageKey);
  let later: { id: string };

  // 700 photos: "Osaka" (400), then "Kyoto" (300), with the numbers 1000 to 1699: two parts, 500 and 200.
  beforeEach(async () => {
    await db.$executeRaw`ALTER SEQUENCE "MediaAsset_seq_seq" RESTART WITH 1000`;
    storage.get = async (key) => Buffer.from(key);
    await db.trip.update({ where: { id: s.a.trip.id }, data: { title: "Osaka", startDate: new Date("2025-01-01") } });
    later = await db.trip.create({ data: { coupleSpaceId: s.a.space.id, title: "Kyoto", startDate: new Date("2025-06-01") } });
    await addPhotos(s.a.trip.id, 400, START, "osaka");
    await addPhotos(later.id, 300, START + 3600_000, "kyoto");
  });

  it("comes in parts that together hold every photo once", async () => {
    expect(await blocks()).toEqual([2, 3]);
    const [first, second] = [await part(2), await part(3)];
    expect([first.size, second.size]).toEqual([PHOTOS_PER_PART, 200]);
    expect(unpacked(first, second)).toEqual(new Set(await keysInBook()));
    const res = await request("?block=3");
    expect(res.headers.get("content-disposition")).toContain("-part-2-of-2.zip");
    const files = openZip(Buffer.from(await res.arrayBuffer()));
    expect(files.get("README-part-2-of-2.txt")!.toString()).toContain("part 2 of 2");
  });

  it("has the pictures of tickets in the last part, each of them once", async () => {
    await book({}, 2);
    const row = { coupleSpaceId: s.a.space.id, mimeType: "image/webp", sizeBytes: 1, width: 1, height: 1, createdAt: new Date(START) };
    const { id: bookingId } = await db.booking.findFirstOrThrow();
    await db.ticket.createMany({ data: ["x", "y"].map((key) => ({ ...row, bookingId, storageKey: key, thumbnailKey: `${key}t` })) }); // at the same moment
    const names = async (block: number) => [...openZip(await bytes(`?block=${block}`)).keys()];
    const [first, last] = [await names(2), await names(3)];
    expect([first, last].map((part) => new Set(part.filter((name) => name.startsWith("tickets/"))).size)).toEqual([0, 4]);
    for (const part of [first, last]) expect(part).toContain("bookings.txt");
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
  // The page is opened again in between, on another day or in a second tab: the parts are the same.
  it.each(changes)("no photo is lost when, between two parts, %s", async (_, change) => {
    const first = await part(2);
    await change();
    const later = await Promise.all((await blocks()).filter((block) => block !== 2).map(part));
    expect(later.length).toBeGreaterThan(0);
    const have = unpacked(first, ...later);
    expect((await keysInBook()).filter((key) => !have.has(key))).toEqual([]);
  });

  it("photos of the same moment never share a name, also when one of them is deleted between two parts", async () => {
    const same = ["kyoto/98", "kyoto/99", "kyoto/100"]; // the numbers 1498, 1499 and 1500: two parts
    await db.mediaAsset.updateMany({ where: { storageKey: { in: same } }, data: { createdAt: new Date(START + 3600_000 + 100_000) } });
    const first = await part(2);
    const gone = await db.mediaAsset.findFirstOrThrow({ where: { storageKey: same[0] } });
    await deleteMediaFor(db, { coupleSpaceId: s.a.space.id, userId: partner.id }, gone.id);
    expect(unpacked(first, await part(3)).size).toBe(700);
  });

  it("asks to look again when a part is empty by now, or the whole book has become too large", async () => {
    await db.mediaAsset.deleteMany({ where: { seq: { gte: 1500 } } });
    expect((await request()).status).toBe(200); // 500 photos
    expect((await request("?block=3")).headers.get("location")).toBe("/settings?data=changed#your-data");
    await addPhotos(s.a.trip.id, 1, Date.now(), "new");
    expect((await request()).headers.get("location")).toBe("/settings?data=changed#your-data");
  });

  it("the whole book can be downloaded five times an hour, however many parts it has", async () => {
    for (let i = 0; i < 10; i++) expect((await request(`?block=${2 + (i % 2)}`)).status).toBe(200);
    expect((await request("?block=2")).headers.get("location")).toBe("/settings?data=too-many#your-data");
  });

  it("a part never holds photos of another book", async () => {
    await upload(s.b.trip.id, null, s.b.space.id, s.b.user.id); // its number is 1700, in the same block
    expect(new Set([...(await part(3)).values()].map((key) => key.split("/")[0]))).toEqual(new Set(["kyoto"]));
  });

  it.each(["0", "1", "4", "2.0", "02", "x", "-2", "", "2,3", "NaN"])("refuses the part %j", async (block) => {
    const res = await request(`?block=${block}`);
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
