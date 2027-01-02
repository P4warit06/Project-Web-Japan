// "Read without internet": the page that is saved, who gets it, and what the service worker does with it.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import manifest from "@/app/manifest";
import type { CurrentUser } from "@/features/auth/dal";
import { addTicketFor, createBookingFor } from "@/features/bookings/core";
import type { BookingInput } from "@/features/bookings/types";
import { createMediaFor } from "@/features/media/core";
import { changeSideFor, createMemoryFor } from "@/features/memories/core";
import { guardCopy, keepCopy, readCopy } from "@/features/offline/copy";
import { MAX_TICKET_BYTES } from "@/features/offline/core";
import { html } from "@/features/offline/html";
import { handleSaveTrip, type SaveTripDeps } from "@/features/offline/http";
import { PAGE_STYLE } from "@/features/offline/style";
import { COPY_CACHE, COPY_DAYS, COPY_END, COPY_HEADER, COPY_PATH, isTooOld, packCopy, unpackCopy } from "@/features/offline/types";
import { addPackingItemsFor, setPackedFor } from "@/features/packing/core";
import { createPlanItemFor } from "@/features/plan/core";
import { MemoryRateLimiter } from "@/lib/security/rate-limit";
import { addPartner, resetDb, seedTwoCouples, testDb } from "./support/db";
import { makeJpeg } from "./support/images";
import { TestStorage } from "./support/storage";

const db = testDb();
let dir: string;
let storage: TestStorage;
let s: Awaited<ReturnType<typeof seedTwoCouples>>;
let user: CurrentUser | null;
let deps: SaveTripDeps;
let jpeg: Buffer;

beforeEach(async () => {
  await resetDb(db);
  s = await seedTwoCouples(db);
  dir = await mkdtemp(join(tmpdir(), "mt-saved-"));
  storage = new TestStorage(dir);
  jpeg ??= await makeJpeg(64, 48);
  user = { id: s.a.user.id, displayName: "User A", coupleSpaceId: s.a.space.id };
  deps = { getUser: async () => user, getLocale: async () => "en", getTimeZone: async () => "Asia/Tokyo", db, storage, limiter: new MemoryRateLimiter(5, 60_000) };
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  await rm(dir, { recursive: true, force: true });
});

const ask = (tripId = s.a.trip.id, origin: string | null = "http://app.test", asked = "") =>
  handleSaveTrip(new Request(`http://app.test/api/saved-trip/${tripId}${asked}`, { method: "POST", headers: { host: "app.test", ...(origin && { origin }) } }), tripId, deps);
const pageOf = async (tripId?: string, asked?: string) => (await ask(tripId, undefined, asked)).text();
const textOf = (page: string) => page.replace(/<style>[^]*<\/style>/, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
/** Asks for the bookings as well. */
const WITH = "?bookings=true";
const flight: BookingInput = { kind: "flight", title: "To Osaka", day: "2026-04-01", startsAt: 1410, endDay: "2026-04-02", endsAt: 445, number: "QX7T2M", address: "BKK", note: "gate 5" };
/** Saves a booking with so many pictures of tickets. */
async function book(input: Partial<BookingInput>, tickets: number) {
  const { id } = (await createBookingFor(db, s.a.space.id, s.a.trip.id, { ...flight, ...input })) as { id: string };
  for (let i = 0; i < tickets; i++) await addTicketFor(db, storage, { coupleSpaceId: s.a.space.id, userId: s.a.user.id }, { bookingId: id, file: await makeJpeg(640 + i, 480) });
}
const upload = (memoryId: string | null = null) =>
  createMediaFor(db, storage, { coupleSpaceId: s.a.space.id, userId: s.a.user.id }, { tripId: s.a.trip.id, memoryId, file: jpeg });

describe("the saved page", () => {
  it("holds plan, packing list, places, memories with both sides, and the small photos", async () => {
    const [book, trip] = [s.a.space.id, s.a.trip.id];
    const sam = await addPartner(db, book, "Sam");
    await db.trip.update({ where: { id: trip }, data: { title: "Kyoto", description: "Slowly", startDate: new Date("2026-04-01"), endDate: new Date("2026-04-05") } });
    const line = { note: null, day: null, startsAt: null, placeId: null };
    await createPlanItemFor(db, book, trip, { ...line, title: "Shrine", note: "Early!", day: "2026-04-02", startsAt: 390, placeId: s.a.place.id });
    await createPlanItemFor(db, book, trip, { ...line, title: "Onsen" });
    await addPackingItemsFor(db, book, { tripId: trip, names: ["Passports", "Umbrella"], carrierId: sam.id });
    await setPackedFor(db, book, (await db.packingItem.findFirstOrThrow({ where: { name: "Passports" } })).id, true);
    const memory = (await createMemoryFor(db, { coupleSpaceId: book, userId: s.a.user.id }, trip, { title: "Rain", content: "Wet\nshoes", happenedAt: new Date("2026-04-02T09:00:00Z"), mood: null, tags: [] }))!;
    await changeSideFor(db, { coupleSpaceId: book, userId: sam.id }, memory, { content: "I liked it", heart: true });
    const [ofMemory, loose] = [await upload(memory), await upload()];

    const res = await ask();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(unpackCopy(res.headers.get(COPY_HEADER)!)).toMatchObject({ tripId: trip, title: "Kyoto", userId: s.a.user.id });
    const page = await res.text();
    expect(page.startsWith("<!doctype html>") && page.endsWith(COPY_END)).toBe(true);
    const text = textOf(page);
    for (const part of ["Kyoto", "Slowly", "Day 2, Thu 2 Apr 06:30 Shrine Place A Early!", "Ideas without a day Onsen", "1 of 2 packed Passports , packed Sam Umbrella Sam", "Rain Written by User A Wet shoes Sam&#39;s side ♥ I liked it", "Memory A"]) {
      expect(text).toContain(part);
    }
    const thumb = async (id: string) => (await storage.get((await db.mediaAsset.findUniqueOrThrow({ where: { id } })).thumbnailKey))!.toString("base64");
    const at = [`data:image/webp;base64,${await thumb(ofMemory.id)}" width="64" height="48" alt="Rain, photo 1"`, `data:image/webp;base64,${await thumb(loose.id)}" width="64" height="48" alt="Kyoto, photo 1"`].map((part) => page.indexOf(part));
    expect(at[0]).toBeGreaterThan(0);
    expect(at[1]).toBeGreaterThan(at[0]);
    expect(page).not.toContain("too large to keep");
  });

  it("needs nothing from outside and has no script; its policy forbids both", async () => {
    await upload();
    const res = await ask();
    const page = await res.text();
    expect(page).not.toMatch(/<script|<link|<iframe|<form|\son\w+=|\sstyle=|url\(|@import/i);
    expect([...page.matchAll(/\b(?:src|href)="([^"]{0,12})/g)].map((m) => m[1]).filter((to) => to !== "/" && !to.startsWith("#") && !to.startsWith("data:image/"))).toEqual([]);
    const policy = res.headers.get("content-security-policy")!;
    const style = /<style>([^]*)<\/style>/.exec(page)![1];
    expect(policy).toContain(`style-src 'sha256-${createHash("sha256").update(style).digest("base64")}'`);
    expect(policy).toContain("default-src 'none'");
    expect(policy).not.toMatch(/unsafe|script-src|https?:/);
  });

  it("SECURITY: shows what people typed as text, never as HTML", async () => {
    const evil = `</style><script>alert(1)</script><img src=x onerror="alert(1)">'&`;
    await db.trip.update({ where: { id: s.a.trip.id }, data: { title: evil, description: evil } });
    await db.memoryEntry.update({ where: { id: s.a.memory.id }, data: { title: evil, content: evil } });
    await db.place.update({ where: { id: s.a.place.id }, data: { name: evil, address: evil, note: evil } });
    await createPlanItemFor(db, s.a.space.id, s.a.trip.id, { title: evil, note: evil, day: null, startsAt: null, placeId: s.a.place.id });
    await addPackingItemsFor(db, s.a.space.id, { tripId: s.a.trip.id, names: [evil], carrierId: null });
    await book({ title: evil, number: evil, address: evil, note: evil }, 1);
    await upload(s.a.memory.id);
    const page = await pageOf(undefined, WITH);
    expect(page).not.toMatch(/<script|<img src=x|onerror="/);
    expect(page.match(/&lt;script&gt;alert\(1\)&lt;\/script&gt;/g)!.length).toBeGreaterThan(16);
    expect(html`<p title="${'"<&'}">${null}${false}${0}${[html`<b>${"<"}</b>`]}</p>`.text).toBe('<p title="&quot;&lt;&amp;">0<b>&lt;</b></p>');
  });

  it("is fine without anything in the trip, in Thai, and says when something did not fit", async () => {
    const empty = await db.trip.create({ data: { coupleSpaceId: s.a.space.id, title: "Empty" } });
    deps.getLocale = async () => "th";
    const page = await pageOf(empty.id);
    expect(page).toContain('<html lang="th"');
    expect(page).toContain("อ่านได้อย่างเดียว");
    expect(page).not.toContain("<nav");
    deps.getLocale = async () => "en";
    await db.memoryEntry.createMany({ data: Array.from({ length: 101 }, (_, i) => ({ tripId: empty.id, title: `m${i}`, content: "x", happenedAt: new Date(i * 60_000) })) });
    const large = await pageOf(empty.id);
    expect(large).toContain("Here are its newest 100 memories and 0 photos.");
    expect(large).not.toContain(">m0<");
  });

  it("has the colours of the app", async () => {
    const app = await readFile("app/globals.css", "utf8");
    const colours = (css: string, name: string) => [...css.matchAll(new RegExp(`--${name}:\\s*(#\\w+)`, "g"))].map((m) => m[1]);
    for (const name of ["paper", "ink", "soft", "rule", "accent"]) expect(colours(PAGE_STYLE, name)).toEqual(colours(app, name));
    for (let i = 0; i < 6; i++) expect([...PAGE_STYLE.matchAll(new RegExp(`\\.line-${i}\\{--line:(#\\w+)`, "g"))].map((m) => m[1])).toEqual(colours(app, `line-${i}`));
  });
});

describe("bookings in the saved page", () => {
  beforeEach(() => db.trip.update({ where: { id: s.a.trip.id }, data: { title: "Kyoto", startDate: new Date("2026-04-01"), endDate: new Date("2026-04-03") } }));
  const ticketFiles = async () => (await db.ticket.findMany({ orderBy: { createdAt: "asc" } })).map((ticket) => ticket.storageKey);

  it("SECURITY: nothing of them unless somebody asks for it, and then it says so", async () => {
    await book({}, 1);
    await createPlanItemFor(db, s.a.space.id, s.a.trip.id, { title: "Shrine", note: null, day: "2026-04-02", startsAt: 390, placeId: null });
    for (const asked of ["", "?bookings=false", "?bookings", "?bookings=1"]) {
      const res = await ask(undefined, undefined, asked);
      expect(unpackCopy(res.headers.get(COPY_HEADER)!).withBookings).toBe(false);
      const page = await res.text();
      expect(page).toContain("Shrine");
      expect(page).toContain("The bookings and tickets are not in it.");
      expect(page).not.toMatch(/QX7T2M|To Osaka|gate 5|Departure|<img/);
    }
  });

  it("stand in the plan and below it, with number and the ticket in its large size", async () => {
    await book({ kind: "hotel", title: "Hotel", day: "2026-04-02", startsAt: 900, endDay: "2026-04-05", endsAt: 600, number: null, address: "Gion 1", note: null }, 0);
    await book({}, 2);
    await upload();
    const res = await ask(undefined, undefined, WITH);
    expect(unpackCopy(res.headers.get(COPY_HEADER)!).withBookings).toBe(true);
    const page = await res.text();
    const text = textOf(page);
    for (const part of [
      "Bookings outside the trip dates 10:00 Sun, 5 Apr 2026 Hotel Check-out",
      "Day 1, Wed 1 Apr 23:30 To Osaka Departure",
      "Day 2, Thu 2 Apr 07:25 To Osaka Arrival 15:00 Hotel Check-in",
      "To Osaka Flight Departure Wed, 1 Apr 2026 23:30 Arrival Thu, 2 Apr 2026 07:25 Booking number QX7T2M BKK gate 5",
      "Hotel Hotel Check-in Thu, 2 Apr 2026 15:00 Check-out Sun, 5 Apr 2026 10:00 Gion 1",
    ]) expect(text).toContain(part);
    const pictures = [...page.matchAll(/<img[^>]*base64,([^"]+)"[^>]*alt="([^"]+)"/g)].map((m) => [m[1], m[2]]);
    const [first, second] = await Promise.all((await ticketFiles()).map(async (key) => (await storage.get(key))!.toString("base64")));
    expect(pictures.map(([, alt]) => alt)).toEqual(["Ticket for “To Osaka”, picture 1", "Ticket for “To Osaka”, picture 2", "Kyoto, photo 1"]);
    expect(pictures.slice(0, 2).map(([data]) => data)).toEqual([first, second]);
    for (const [, id] of page.matchAll(/href="#([^"]+)"/g)) expect(page).toContain(`id="${id}"`);
    expect(page).not.toMatch(/not in this copy|No room|are not in it/);
  });

  it("names the tickets for which there is no room, and takes a smaller one that still fits", async () => {
    await book({ title: "Huge", day: "2026-04-01" }, 1);
    await book({ title: "Small", day: "2026-04-02", endDay: "2026-04-03" }, 1);
    await db.ticket.updateMany({ where: { booking: { title: "Huge" } }, data: { sizeBytes: MAX_TICKET_BYTES + 1 } });
    await db.ticket.updateMany({ where: { booking: { title: "Small" } }, data: { sizeBytes: MAX_TICKET_BYTES } });
    const page = await pageOf(undefined, WITH);
    expect(page).toContain("No room for all pictures of tickets. Missing here: Huge. Open the app");
    expect(page).toContain("The picture of this ticket is not in this copy.");
    expect([...page.matchAll(/<img[^>]*alt="([^"]+)"/g)].map((m) => m[1])).toEqual(["Ticket for “Small”, picture 1"]);
  });

  it("says at its place when the file of a ticket is gone, and keeps the other pictures in order", async () => {
    await book({}, 2);
    await upload();
    await storage.delete((await ticketFiles())[0]);
    const page = await pageOf(undefined, WITH);
    expect([...page.matchAll(/<img[^>]*alt="([^"]+)"|(The picture of this ticket)/g)].map((m) => m[1] ?? m[2])).toEqual([
      "The picture of this ticket", "Ticket for “To Osaka”, picture 2", "Kyoto, photo 1",
    ]);
  });

  it("does not speak of them where there are none, nor of those of other trips", async () => {
    await createBookingFor(db, s.b.space.id, s.b.trip.id, { ...flight, number: "THEIRS" });
    for (const asked of ["", WITH]) {
      const res = await ask(undefined, undefined, asked);
      expect(unpackCopy(res.headers.get(COPY_HEADER)!).withBookings).toBe(false);
      expect(await res.text()).not.toMatch(/THEIRS|ookings/);
    }
  });
});

describe("who gets it", () => {
  const reason = async (res: Response) => [res.status, (await res.json()).error, res.headers.get(COPY_HEADER)];

  it("SECURITY: only somebody signed in, only trips of their own book, only from our own site", async () => {
    expect(await reason(await ask(s.b.trip.id))).toEqual([404, "errors.notFound", null]);
    expect(await reason(await ask("no-such-trip"))).toEqual([404, "errors.notFound", null]);
    expect((await ask(s.a.trip.id, "https://evil.example")).status).toBe(403);
    expect((await ask(s.a.trip.id, null)).status).toBe(403);
    user = null;
    expect(await reason(await ask())).toEqual([401, "errors.signedOut", null]);
  });

  it("not too often", async () => {
    deps.limiter = new MemoryRateLimiter(1, 60_000);
    expect((await ask()).status).toBe(200);
    expect(await reason(await ask())).toEqual([429, "saved.tooMany", null]);
  });

  it("holds nothing of anybody's chat", async () => {
    await db.chatSession.create({ data: { coupleSpaceId: s.a.space.id, userId: s.a.user.id, memoryEnabled: false, messages: { create: { role: "user", content: "SECRET" } } } });
    expect(await pageOf()).not.toContain("SECRET");
  });
});

describe("when photos cannot be read", () => {
  it("leaves out one that is gone, but breaks off if the storage is down", async () => {
    const [gone] = [await upload(), await upload()];
    await storage.delete((await db.mediaAsset.findUniqueOrThrow({ where: { id: gone.id } })).thumbnailKey);
    expect((await pageOf()).match(/<img /g)).toHaveLength(1);
    storage.failing = (action) => action === "get";
    await expect(pageOf()).rejects.toThrow("storage is down");
  });

  it("reads ahead, but keeps the order", async () => {
    const photos = [];
    for (let i = 0; i < 20; i++) photos.push(await upload());
    const files = await db.mediaAsset.findMany({ orderBy: { createdAt: "asc" } });
    let [now, most] = [0, 0];
    vi.spyOn(storage, "get").mockImplementation(async (key) => {
      most = Math.max(most, ++now);
      await new Promise((done) => setTimeout(done, Math.random() * 5));
      now--;
      return Buffer.from(key);
    });
    const page = await pageOf();
    const order = [...page.matchAll(/base64,([^"]+)/g)].map((m) => Buffer.from(m[1], "base64").toString());
    expect(order).toEqual(files.map((file) => file.thumbnailKey));
    expect(most).toBe(8);
  });
});

/** The browser's store for answers, as far as it is used here. */
class FakeCaches {
  readonly all = new Map<string, Map<string, Response>>();
  async open(name: string) {
    const cache = this.all.get(name) ?? this.all.set(name, new Map()).get(name)!;
    return { put: async (path: string, res: Response) => void cache.set(path, res) };
  }
  async match(path: string, { cacheName }: { cacheName: string }) {
    return this.all.get(cacheName)?.get(path)?.clone();
  }
  async has(name: string) {
    return this.all.has(name);
  }
  async delete(name: string) {
    return this.all.delete(name);
  }
}

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const copyBy = (userId: string, savedAt = daysAgo(0)) => new Response("COPY", { headers: { [COPY_HEADER]: packCopy({ tripId: "t", title: "ทริป", userId, savedAt, withBookings: false }) } });

describe("in the browser", () => {
  let store: FakeCaches;
  let registered: boolean;
  beforeEach(() => {
    store = new FakeCaches();
    registered = false;
    const registration = { unregister: async () => void (registered = false) };
    vi.stubGlobal("caches", store);
    vi.stubGlobal("navigator", {
      userAgent: "test",
      serviceWorker: { register: async () => void (registered = true), ready: Promise.resolve(registration), getRegistration: async () => (registered ? registration : undefined) },
    });
    vi.stubGlobal("fetch", (path: string) => {
      const { pathname, search } = new URL(path, "http://app.test");
      return ask(pathname.split("/").at(-1), undefined, search);
    });
  });

  it("keeps the page together with its policy", async () => {
    const result = await keepCopy(s.a.trip.id);
    expect(result).toEqual({ copy: await readCopy() });
    const kept = (await store.match(COPY_PATH, { cacheName: COPY_CACHE }))!;
    expect(kept.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect([...kept.headers.keys()].sort()).toEqual(["content-security-policy", "content-type", "x-content-type-options", COPY_HEADER.toLowerCase()]);
    expect(await kept.text()).toContain("Trip A");
    expect(registered).toBe(true);
  });

  it("keeps the bookings only if they were asked for", async () => {
    await book({}, 1);
    const kept = async () => (await store.match(COPY_PATH, { cacheName: COPY_CACHE }))!.text();
    expect(await keepCopy(s.a.trip.id, true)).toMatchObject({ copy: { withBookings: true } });
    expect(await kept()).toContain("QX7T2M");
    expect(await keepCopy(s.a.trip.id)).toMatchObject({ copy: { withBookings: false } }); // takes them off the phone again
    expect(await kept()).not.toContain("QX7T2M");
  });

  it("keeps the old copy when the new one does not arrive whole", async () => {
    await keepCopy(s.a.trip.id);
    const before = await readCopy();
    expect(await keepCopy(s.b.trip.id)).toEqual({ error: "errors.notFound" });
    await upload();
    storage.failing = (action) => action === "get";
    expect(await keepCopy(s.a.trip.id)).toEqual({ error: "saved.failed" });
    vi.stubGlobal("fetch", async () => new Response("<html>half", { headers: { [COPY_HEADER]: "%7B%7D" } }));
    expect(await keepCopy(s.a.trip.id)).toEqual({ error: "saved.failed" });
    vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("offline")));
    expect(await keepCopy(s.a.trip.id)).toEqual({ error: "saved.failed" });
    expect(await readCopy()).toEqual(before);
  });

  it("SECURITY: wipes it for everybody but the one who saved it, and after 30 days", async () => {
    const left = async (savedBy: string, savedAt: string, me: string | null) => {
      registered = true;
      await (await store.open(COPY_CACHE)).put(COPY_PATH, copyBy(savedBy, savedAt));
      await guardCopy(me);
      expect(registered).toBe(store.all.size > 0);
      return store.all.size;
    };
    expect(await left("alex", daysAgo(COPY_DAYS - 1), "alex")).toBe(1);
    expect(await left("alex", daysAgo(COPY_DAYS), "alex")).toBe(0);
    expect(await left("alex", daysAgo(0), "sam")).toBe(0);
    expect(await left("alex", daysAgo(0), null)).toBe(0); // signed out
    expect(await left("alex", "no date", "alex")).toBe(0);
    await (await store.open(COPY_CACHE)).put(COPY_PATH, new Response("whose?"));
    await guardCopy("alex");
    expect(store.all.size).toBe(0);
    expect(isTooOld({ savedAt: daysAgo(1) })).toBe(false);
  });

  it("does not say that it is saved when it is not there afterwards", async () => {
    store.open = async () => ({ put: async () => {} });
    expect(await keepCopy(s.a.trip.id)).toEqual({ error: "saved.failed" });
  });

  it("does not mind a browser that has none of this", async () => {
    vi.stubGlobal("caches", undefined);
    vi.stubGlobal("navigator", {});
    expect(await readCopy()).toBeNull();
    await expect(guardCopy(null)).resolves.toBeUndefined();
  });
});

describe("the service worker", () => {
  type Asked = { path?: string; mode?: string; method?: string; early?: Promise<Response | undefined> };
  let store: FakeCaches;
  let network: () => Promise<Response>;
  let ask: (asked?: Asked) => Promise<string> | undefined;
  let unregister: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    store = new FakeCaches();
    network = async () => new Response("PAGE");
    unregister = vi.fn();
    const listeners: Record<string, (event: unknown) => void> = {};
    runInNewContext(await readFile("public/sw.js", "utf8"), {
      self: { registration: { unregister }, addEventListener: (name: string, does: (event: unknown) => void) => (listeners[name] = does) },
      caches: store, fetch: () => network(), URL, setTimeout: (...args: Parameters<typeof setTimeout>) => setTimeout(...args),
    });
    ask = ({ path = "/trips/x", mode = "navigate", method = "GET", early } = {}) => {
      let answer: Promise<Response> | undefined;
      listeners.fetch({ request: { url: `https://book.example${path}`, mode, method }, preloadResponse: early, respondWith: (res: Promise<Response>) => (answer = res) });
      return answer?.then((res) => res.text());
    };
  });
  const save = async (savedAt?: string) => (await store.open(COPY_CACHE)).put(COPY_PATH, copyBy("alex", savedAt));
  const offline = async (): Promise<Response> => Promise.reject(new TypeError("offline"));

  it("gets out of the way while there is internet", async () => {
    await save();
    expect(await ask()).toBe("PAGE");
    expect(await ask({ early: Promise.resolve(new Response("EARLY")) })).toBe("EARLY");
    for (const other of [{ mode: "cors" }, { mode: "no-cors" }, { method: "POST" }, { path: "/login?code=1" }, { path: "/api/export" }]) expect(ask(other)).toBeUndefined();
  });

  it("shows the copy without internet, whichever page was asked for", async () => {
    await save();
    network = offline;
    expect(await ask({ path: "/" })).toBe("COPY");
    expect(await ask({ early: Promise.reject(new TypeError("offline")) })).toBe("COPY");
  });

  it("shows the copy at its own address without asking the network", async () => {
    await save();
    network = () => expect.unreachable();
    expect(await ask({ path: COPY_PATH })).toBe("COPY");
  });

  it("does not wait for ever, but without a copy it does", async () => {
    vi.useFakeTimers();
    let answer: (res: Response) => void = () => {};
    network = () => new Promise((done) => (answer = done));
    const waits = ask()!;
    await vi.advanceTimersByTimeAsync(60_000);
    answer(new Response("LATE"));
    expect(await waits).toBe("LATE");
    await save();
    const shows = ask()!;
    await vi.advanceTimersByTimeAsync(8000);
    expect(await shows).toBe("COPY");
  });

  it("has nothing to show after 30 days or without a copy", async () => {
    network = offline;
    await expect(ask()).rejects.toThrow("offline");
    await save(daysAgo(COPY_DAYS));
    await expect(ask()).rejects.toThrow("offline");
    expect(store.all.size).toBe(0);
    expect(unregister).toHaveBeenCalledOnce();
    network = async () => new Response("NOT FOUND");
    expect(await ask({ path: COPY_PATH })).toBe("NOT FOUND");
  });
});

describe("on the home screen", () => {
  it("has a name and icons that exist", async () => {
    const { icons, start_url, display, name } = manifest();
    expect([start_url, display, name]).toEqual(["/", "standalone", "Memory Trip"]);
    for (const { src } of icons!) expect((await readFile(`public${src}`)).subarray(1, 4).toString()).toBe("PNG");
  });
});
