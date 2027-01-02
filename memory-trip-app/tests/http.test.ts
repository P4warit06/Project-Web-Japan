// The routes for photos and tickets, tested through their real handlers with injected dependencies.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CurrentUser } from "@/features/auth/dal";
import { handleBinThumbGet } from "@/features/bin/http";
import { handleTicketGet, handleTicketUpload } from "@/features/bookings/http";
import { deleteMediaFor } from "@/features/media/core";
import { handleMediaGet, handleUpload, type MediaHttpDeps } from "@/features/media/http";
import { MAX_UPLOAD_BYTES } from "@/features/media/types";
import { MemoryRateLimiter } from "@/lib/security/rate-limit";
import { safeReturnTo } from "@/lib/security/origin";
import { LocalStorage } from "@/lib/storage/local";
import { makeJpeg } from "./support/images";
import { resetDb, seedTwoCouples, testDb } from "./support/db";

const db = testDb();
let dir: string;
let s: Awaited<ReturnType<typeof seedTwoCouples>>;
let bookings: { a: string; b: string };
let user: CurrentUser | null;
let deps: MediaHttpDeps;

beforeEach(async () => {
  await resetDb(db);
  s = await seedTwoCouples(db);
  const book = async (tripId: string) => (await db.booking.create({ data: { tripId, kind: "train", title: "t", day: new Date("2026-03-01") } })).id;
  bookings = { a: await book(s.a.trip.id), b: await book(s.b.trip.id) };
  dir = await mkdtemp(join(tmpdir(), "mt-http-"));
  user = { id: s.a.user.id, displayName: "A", coupleSpaceId: s.a.space.id };
  deps = { getUser: async () => user, db, storage: new LocalStorage(dir), limiter: new MemoryRateLimiter(30, 60_000) };
});
afterEach(() => rm(dir, { recursive: true, force: true }));

/** Both take in one picture. `fields`: what comes with it. */
const uploads = {
  "POST /api/media": { handle: handleUpload, fields: () => ({ tripId: s.a.trip.id }), foreign: () => ({ tripId: s.b.trip.id }), bad: { tripId: "../../x" } },
  "POST /api/tickets": { handle: handleTicketUpload, fields: () => ({ bookingId: bookings.a }), foreign: () => ({ bookingId: bookings.b }), bad: { bookingId: "../../x" } },
};
type Route = keyof typeof uploads;

type Opts = { origin?: string | null; length?: string | null; fields?: Record<string, string>; file?: Buffer | null };
async function post(o: Opts = {}, route: Route = "POST /api/media") {
  const { handle, fields } = uploads[route];
  const address = `http://app.test${route.split(" ")[1]}`;
  const form = new FormData();
  const file = o.file === undefined ? await makeJpeg(400, 300) : o.file;
  if (file) form.set("file", new File([new Uint8Array(file)], "photo.jpg", { type: "image/jpeg" }));
  for (const [k, v] of Object.entries(o.fields ?? fields())) form.set(k, v);
  const headers = new Headers({ host: "app.test" });
  if (o.origin !== null) headers.set("origin", o.origin ?? "http://app.test");
  const body = new Request(address, { method: "POST", body: form });
  const raw = await body.arrayBuffer();
  const ct = body.headers.get("content-type")!;
  headers.set("content-type", ct);
  if (o.length !== null) headers.set("content-length", o.length ?? String(raw.byteLength));
  return handle(new Request(address, { method: "POST", headers, body: raw }), deps);
}

describe.each(Object.keys(uploads) as Route[])("%s", (route) => {
  const send = (o?: Opts) => post(o, route);
  const count = async () => (await db.mediaAsset.count()) + (await db.ticket.count());

  it("201 for a valid picture, and nobody keeps the answer", async () => {
    const res = await send();
    expect([res.status, (await res.json()).ok, res.headers.get("cache-control"), await count()]).toEqual([201, true, "no-store", 1]);
  });

  it("403 without an Origin header or from another site (CSRF)", async () => {
    expect((await send({ origin: null })).status).toBe(403);
    expect((await send({ origin: "https://evil.example" })).status).toBe(403);
    expect(await count()).toBe(0);
  });

  it("401 when not signed in", async () => {
    user = null;
    expect((await send()).status).toBe(401);
  });

  it("411 without a content length, 413 when the declared body is too big", async () => {
    expect((await send({ length: null })).status).toBe(411);
    const res = await send({ length: String(MAX_UPLOAD_BYTES + 1_000_000) });
    expect(res.status).toBe(413);
    expect((await res.json()).error).toBe("errors.fileTooLarge");
  });

  it("413 when the file itself is over the limit", async () => {
    const big = Buffer.alloc(MAX_UPLOAD_BYTES + 1, 1);
    expect((await send({ file: big })).status).toBe(413);
  });

  it.each([["a program", "MZ not an image"], ["a PDF", "%PDF-1.7 a ticket"], ["nothing", ""]])("415 for %s", async (_what, bytes) => {
    const res = await send({ file: Buffer.from(bytes) });
    expect([res.status, (await res.json()).error, await count()]).toEqual([415, "errors.unsupportedImage", 0]);
  });

  it("400 for missing or malformed fields", async () => {
    expect((await send({ file: null })).status).toBe(400);
    expect((await send({ fields: {} })).status).toBe(400);
    expect((await send({ fields: uploads[route].bad })).status).toBe(400);
  });

  it("404 for something of another couple", async () => {
    expect((await send({ fields: uploads[route].foreign() })).status).toBe(404);
    expect(await count()).toBe(0);
  });

  it("429 after too many uploads, of both kinds together", async () => {
    deps.limiter = new MemoryRateLimiter(2, 60_000);
    expect((await post({}, "POST /api/media")).status).toBe(201);
    expect((await post({}, "POST /api/tickets")).status).toBe(201);
    const res = await send();
    expect(res.status).toBe(429);
    expect((await res.json()).error).toBe("errors.tooManyRequests");
  });
});

describe("POST /api/media, what only a photo has", () => {
  it("answers with the photo", async () => {
    expect((await (await post()).json()).media).toMatchObject({ tripId: s.a.trip.id, memoryId: null });
  });

  it("400 for a memory that can be none, 404 for another couple's", async () => {
    expect((await post({ fields: { tripId: s.a.trip.id, memoryId: "a b" } })).status).toBe(400);
    expect((await post({ fields: { tripId: s.a.trip.id, memoryId: s.b.memory.id } })).status).toBe(404);
  });

  it("a time that cannot be true is as good as none", async () => {
    expect((await (await post({ fields: { tripId: s.a.trip.id, takenAt: "2026-13-41T99:99" } })).json()).media.takenAt).toBeNull();
  });
});

describe("GET /api/media/[id]", () => {
  const get = (id: string, q = "") => handleMediaGet(new Request(`http://app.test/api/media/${id}${q}`), id, deps);
  const uploaded = async () => (await (await post()).json()).media.id as string;

  it("serves the photo with safe headers (thumb and full)", async () => {
    const id = (await (await post({ file: await makeJpeg(1600, 1200) })).json()).media.id as string;
    const full = await get(id);
    const thumb = await get(id, "?size=thumb");
    expect([full.status, thumb.status]).toEqual([200, 200]);
    expect(full.headers.get("content-type")).toBe("image/webp");
    expect(full.headers.get("cache-control")).toContain("private");
    expect(full.headers.get("vary")).toBe("Cookie"); // asks again after signing out
    expect(full.headers.get("x-content-type-options")).toBe("nosniff");
    expect(full.headers.get("content-security-policy")).toContain("sandbox");
    expect((await sharp(Buffer.from(await full.arrayBuffer())).metadata()).width).toBe(1600);
    expect((await sharp(Buffer.from(await thumb.arrayBuffer())).metadata()).width).toBe(480);
  });

  it("401 when signed out", async () => {
    const id = await uploaded();
    user = null;
    expect((await get(id)).status).toBe(401);
  });

  it("404 (not 403) for another couple's photo, so existence is not revealed", async () => {
    const id = await uploaded();
    user = { id: s.b.user.id, displayName: "B", coupleSpaceId: s.b.space.id };
    expect((await get(id)).status).toBe(404);
    expect((await get(id, "?size=thumb")).status).toBe(404);
  });

  it("404 for unknown ids and path-like ids", async () => {
    expect((await get("nope")).status).toBe(404);
    expect((await get("..%2F..%2Fetc%2Fpasswd")).status).toBe(404);
  });
});

describe("GET /api/tickets/[id]", () => {
  const get = (id: string, q = "") => handleTicketGet(new Request(`http://app.test/api/tickets/${id}${q}`), id, deps);
  const uploaded = async () => (await (await post({ file: await makeJpeg(1600, 1200) }, "POST /api/tickets")).json()).ticket.id as string;

  it("serves it large and as a square, and no browser may keep it", async () => {
    const id = await uploaded();
    const [full, thumb] = [await get(id), await get(id, "?size=thumb")];
    for (const res of [full, thumb]) {
      expect([res.status, res.headers.get("content-type"), res.headers.get("cache-control"), res.headers.get("x-content-type-options")]).toEqual([200, "image/webp", "no-store", "nosniff"]);
      expect(res.headers.get("content-security-policy")).toContain("sandbox");
    }
    const sizes = await Promise.all([full, thumb].map(async (res) => sharp(Buffer.from(await res.arrayBuffer())).metadata()));
    expect(sizes.map(({ width, height }) => [width, height])).toEqual([[1600, 1200], [480, 480]]);
  });

  it("401 when signed out, 404 (not 403) for another couple, unknown ids, and as a photo", async () => {
    const id = await uploaded();
    expect((await handleMediaGet(new Request(`http://app.test/api/media/${id}`), id, deps)).status).toBe(404);
    expect((await get("nope")).status).toBe(404);
    expect((await get("..%2F..%2Fetc%2Fpasswd")).status).toBe(404);
    user = { id: s.b.user.id, displayName: "B", coupleSpaceId: s.b.space.id };
    expect([(await get(id)).status, (await get(id, "?size=thumb")).status]).toEqual([404, 404]);
    user = null;
    const res = await get(id);
    expect([res.status, res.headers.get("cache-control")]).toEqual([401, "no-store"]);
  });
});

describe("GET /api/bin/[photoId]", () => {
  const inBin = async () => {
    const id = (await (await post({ file: await makeJpeg(1600, 1200) })).json()).media.id as string;
    await deleteMediaFor(db, { coupleSpaceId: s.a.space.id, userId: s.a.user.id }, id);
    return id;
  };

  it("serves the small picture, which no browser may keep: soon it is gone for good", async () => {
    const id = await inBin();
    const res = await handleBinThumbGet(id, deps);
    expect([res.status, res.headers.get("content-type"), res.headers.get("cache-control"), res.headers.get("x-content-type-options")]).toEqual([200, "image/webp", "no-store", "nosniff"]);
    expect(res.headers.get("content-security-policy")).toContain("sandbox");
    expect((await sharp(Buffer.from(await res.arrayBuffer())).metadata()).width).toBe(480);
    expect((await handleMediaGet(new Request(`http://app.test/api/media/${id}`), id, deps)).status).toBe(404);
  });

  it("404 for a photo that is not in the bin, 401 when signed out", async () => {
    const id = (await (await post()).json()).media.id as string;
    expect((await handleBinThumbGet(id, deps)).status).toBe(404);
    expect((await handleBinThumbGet("nope", deps)).status).toBe(404);
    const binned = await inBin();
    user = null;
    const res = await handleBinThumbGet(binned, deps);
    expect([res.status, res.headers.get("cache-control")]).toEqual([401, "no-store"]);
  });

  it("404 (not 403) for another couple's photo, so existence is not revealed", async () => {
    const id = await inBin();
    user = { id: s.b.user.id, displayName: "B", coupleSpaceId: s.b.space.id };
    expect((await handleBinThumbGet(id, deps)).status).toBe(404);
  });
});

describe("safeReturnTo (open redirect guard)", () => {
  it("allows only same-site paths", () => {
    expect(safeReturnTo("/gallery", "/x")).toBe("/gallery");
    expect(safeReturnTo("/trips/abc?cursor=1", "/x")).toBe("/trips/abc?cursor=1");
    for (const bad of ["//evil.com", "https://evil.com", "/\\evil.com", "javascript:alert(1)", "gallery", "", "/a\nb", undefined, 42]) {
      expect(safeReturnTo(bad, "/x")).toBe("/x");
    }
  });
});
