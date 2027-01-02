// How fast is the app with 600 photos, many hearts on them, more memories than fit into the book of a year, all the bookings a
// trip can have, a full wish list and a full letter box? Makes a book of its own in the LOCAL database and storage, measures, and deletes the book again. Start the production build first
// (npm run build, npm start).
//   npm run load:check                       (server: NEXT_PUBLIC_APP_URL)
//   npm run load:check -- --keep             (leaves the book, prints its session cookie)
// It refuses to run against anything that is not on this computer.
import http from "node:http";
import { gunzipSync } from "node:zlib";
import { PrismaPg } from "@prisma/adapter-pg";
import { config } from "dotenv";
import { SignJWT } from "jose";
import sharp from "sharp";
import { PrismaClient } from "../app/generated/prisma/client";
import { addTicketFor, listBookingsFor } from "../features/bookings/core";
import { BOOKING_KINDS, MAX_BOOKINGS, MAX_TICKETS } from "../features/bookings/types";
import { getTripBookFor } from "../features/book/core";
import { MAX_BOOK_MEMORIES } from "../features/book/types";
import { createMediaFor, listMediaFor } from "../features/media/core";
import { deleteMarkedFiles } from "../features/media/files";
import { getTidyFor } from "../features/media/tidy";
import { getTripFor } from "../features/trips/core";
import { readTripToSaveFor } from "../features/offline/core";
import { WITH_BOOKINGS } from "../features/offline/types";
import { readBookFor } from "../features/privacy/export-data";
import { blocksFor } from "../features/privacy/export-parts";
import { leaveBookFor } from "../features/privacy/core";
import { listLettersFor, nextLetterFor } from "../features/letters/core";
import { MAX_LETTER_LENGTH, MAX_WAITING } from "../features/letters/types";
import { listWishesFor } from "../features/wishes/core";
import { MAX_WISHES } from "../features/wishes/types";
import { getYearBookFor, getYearFor, listYearsFor } from "../features/years/core";
import { LocalStorage } from "../lib/storage/local";
import { isOnThisComputer } from "../lib/storage/where";

config({ path: [".env.local", ".env"], quiet: true });

const PHOTOS_PER_TRIP = [300, 100, 80, 60, 40, 20];
const YEAR = 2026; // all photos and memories are from this one
const { DATABASE_URL = "", NEXT_PUBLIC_APP_URL: SERVER = "", SESSION_SECRET = "", STORAGE_PROVIDER = "local" } = process.env;

if (!isOnThisComputer(DATABASE_URL) || !isOnThisComputer(SERVER) || STORAGE_PROVIDER !== "local" || process.env.VERCEL || process.env.NODE_ENV === "production") {
  console.error("Refused: the load check only runs with a database, a server and a photo storage on this computer.");
  process.exit(2);
}

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL }), log: [{ emit: "event", level: "query" }] });
const queries: { sql: string; params: string }[] = [];
db.$on("query", (e) => queries.push({ sql: e.query, params: e.params }));
const storage = new LocalStorage();

/** Different noise in every photo, so that the files are about as large as real ones. */
const photo = () =>
  sharp({ create: { width: 1200, height: 900, channels: 3, background: "#789", noise: { type: "gaussian", mean: 128, sigma: 40 } } })
    .blur(2)
    .jpeg()
    .toBuffer();

async function makeBook() {
  const user = await db.user.create({ data: { displayName: "Load check" } });
  const other = await db.user.create({ data: { displayName: "The other one" } });
  const members = { create: [{ userId: user.id, role: "owner" }, { userId: other.id, role: "partner" }] };
  const book = await db.coupleSpace.create({ data: { name: "Load check", ownerId: user.id, members } });
  const actor = { coupleSpaceId: book.id, userId: user.id };
  const partner = { coupleSpaceId: book.id, userId: other.id };
  const trips: string[] = [];
  for (const [i, count] of PHOTOS_PER_TRIP.entries()) {
    const { id } = await db.trip.create({ data: { coupleSpaceId: book.id, title: `Trip ${i + 1}` } });
    trips.push(id);
    for (let done = 0; done < count; done += 10) {
      // Twenty photos a day, and every tenth photo without a date, as from a phone that leaves it out.
      const takenAt = (n: number) => (n % 10 === 9 ? null : new Date(Date.UTC(YEAR, 3, 1 + Math.floor(n / 20), 8, n % 60)));
      await Promise.all(
        Array.from({ length: 10 }, async (_, n) => createMediaFor(db, storage, actor, { tripId: id, memoryId: null, file: await photo(), takenAt: takenAt(done + n) })),
      );
    }
  }
  const content = "We got lost, and found the best noodles of the whole trip. ".repeat(6);
  const memories = Array.from({ length: MAX_BOOK_MEMORIES + 50 }, (_, i) => ({
    tripId: trips[1 + (i % (trips.length - 1))], authorId: user.id, title: `Memory ${i + 1}`, content, happenedAt: new Date(Date.UTC(YEAR, 3, 1 + (i % 28), 9 + (i % 12))),
  }));
  await db.memoryEntry.createMany({ data: memories });
  // Every second photo has a heart of one of them, every third one of the other: every sixth has both.
  const photos = await db.mediaAsset.findMany({ where: { coupleSpaceId: book.id }, select: { id: true }, orderBy: { seq: "asc" } });
  const loved = (every: number, userId: string) => photos.filter((_, n) => n % every === 0).map(({ id }) => ({ mediaId: id, userId }));
  await db.photoHeart.createMany({ data: [...loved(2, user.id), ...loved(3, other.id)] });
  for (let i = 0; i < MAX_BOOKINGS; i++) {
    const when = { day: new Date(Date.UTC(2026, 3, 1 + Math.floor(i / 4))), startsAt: 540 + i, number: `ABC${i}`, address: "68 Fukakusa Yabunouchicho, Kyoto" };
    const booking = await db.booking.create({ data: { tripId: trips[0], kind: BOOKING_KINDS[i % BOOKING_KINDS.length], title: `Booking ${i + 1}`, ...when } });
    await Promise.all(Array.from({ length: MAX_TICKETS }, async () => addTicketFor(db, storage, actor, { bookingId: booking.id, file: await photo() })));
  }
  const wishes = Array.from({ length: MAX_WISHES }, (_, i) => ({ id: `${book.id}-wish-${i}`, name: `Wish number ${i + 1}` }));
  const details = { coupleSpaceId: book.id, addedById: user.id, address: "68 Fukakusa Yabunouchicho, Kyoto", note: "Early in the morning there are few people. ".repeat(5) };
  await db.wish.createMany({ data: wishes.map((wish) => ({ ...wish, ...details })) });
  await db.wishHeart.createMany({ data: wishes.map((wish) => ({ wishId: wish.id, userId: user.id })) });
  // As many as can wait, in both directions, and as many that were opened. All of them as long as can be.
  const letter = { coupleSpaceId: book.id, content: "x".repeat(MAX_LETTER_LENGTH), writtenOn: new Date("2026-01-01") };
  const from = { authorId: user.id, recipientId: other.id };
  const to = { authorId: other.id, recipientId: user.id };
  const waits = { opensOn: new Date("2099-01-01"), opensAt: new Date("2099-01-01") };
  const opened = { opensOn: new Date("2026-02-14"), opensAt: new Date("2026-02-14"), openedAt: new Date("2026-02-14") };
  for (const kind of [{ ...from, ...waits }, { ...to, ...waits }, { ...from, ...opened }, { ...to, ...opened }]) {
    await db.letter.createMany({ data: Array.from({ length: MAX_WAITING }, () => ({ ...letter, ...kind })) });
  }
  await db.$executeRaw`ANALYZE "MediaAsset", "PhotoHeart", "Letter"`;
  return { actor, partner, bigTrip: trips[0] };
}

/** Runs it five times and prints the middle time, and the queries of one run. */
async function measure<T>(what: string, run: () => Promise<T>): Promise<T> {
  const times: number[] = [];
  let result!: T;
  for (let i = 0; i < 5; i++) {
    queries.length = 0;
    const start = performance.now();
    result = await run();
    times.push(performance.now() - start);
  }
  console.log(`${what}: ${queries.length} queries, ${middle(times)} ms`);
  return result;
}
const middle = (times: number[]) => times.sort((a, b) => a - b)[Math.floor(times.length / 2)].toFixed(1);

/** What the database does for the last query on the photos. */
async function explainPhotoQuery() {
  const main = queries.filter((q) => q.sql.includes('FROM "public"."MediaAsset"')).at(-1)!;
  const plan = await db.$queryRawUnsafe<{ "QUERY PLAN": string }[]>(`EXPLAIN (ANALYZE, BUFFERS) ${main.sql}`, ...JSON.parse(main.params));
  console.log(plan.map((row) => `    ${row["QUERY PLAN"]}`).join("\n"));
}

/** Bytes as they go over the wire (compressed), and the time until the last one. */
function request(method: string, path: string, cookie: string) {
  return new Promise<{ status?: number; bytes: number; ms: number; body: Buffer }>((resolve, reject) => {
    const start = performance.now();
    const headers = { cookie, origin: new URL(SERVER).origin, "accept-encoding": path.startsWith("/api/") ? "identity" : "gzip" };
    http
      .request(new URL(path, SERVER), { method, headers }, (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("error", reject);
        res.on("end", () => {
          const body = Buffer.concat(chunks);
          resolve({ status: res.statusCode, bytes: body.length, ms: performance.now() - start, body });
        });
      })
      .on("error", reject)
      .end();
  });
}

const kB = (bytes: number) => `${Math.round(bytes / 1000)} kB`;

async function measurePage(what: string, path: string, cookie: string) {
  await request("GET", path, cookie); // the first call loads the code
  const calls = [];
  for (let i = 0; i < 5; i++) calls.push(await request("GET", path, cookie));
  const [page] = calls;
  if (page.status !== 200) throw new Error(`${path} answered ${page.status}. Is the server running with the same .env.local?`);
  const html = gunzipSync(page.body).toString();
  const photos = [...new Set([...html.matchAll(/<img[^>]*?src="(\/api\/(?:media|tickets)\/[^"]+)"/g)].map((m) => m[1].replaceAll("&amp;", "&")))];
  const sizes = await Promise.all(photos.map(async (src) => (await request("GET", src, cookie)).bytes));
  const total = sizes.reduce((sum, size) => sum + size, 0);
  console.log(`${what}: ${middle(calls.map((call) => call.ms))} ms, page ${kB(page.bytes)}, ${photos.length} photos ${kB(total)}`);
}

async function main() {
  console.log(`Making a book with ${PHOTOS_PER_TRIP.reduce((a, b) => a + b)} photos …`);
  const { actor, partner, bigTrip } = await makeBook();
  const { coupleSpaceId } = actor;
  try {
    console.log("\nReading the data, without the network:");
    await measure("Gallery, page 1", () => listMediaFor(db, actor));
    await explainPhotoQuery();
    let cursor: string | undefined;
    for (let page = 1; page < 20; page++) cursor = (await listMediaFor(db, actor, { cursor })).nextCursor!;
    await measure("Gallery, page 20", () => listMediaFor(db, actor, { cursor }));
    await explainPhotoQuery();
    await measure("Gallery, what both love", () => listMediaFor(db, actor, { hearts: "both" }));
    await explainPhotoQuery();
    await measure("Trip with 300 photos", () => getTripFor(db, coupleSpaceId, bigTrip));
    await explainPhotoQuery();
    await measure("Its photos, to tidy them", () => getTidyFor(db, actor, bigTrip));
    await measure("The book of that trip", () => getTripBookFor(db, actor, bigTrip));
    await measure("The book, only photos with a heart", () => getTripBookFor(db, actor, bigTrip, "any"));
    const today = `${YEAR + 1}-01-01`;
    await measure("The year of all these photos", () => getYearFor(db, coupleSpaceId, YEAR, today));
    await measure("The years there are", () => listYearsFor(db, coupleSpaceId, today));
    await measure("The book of that year", () => getYearBookFor(db, actor, YEAR, today));
    await measure("All bookings it can have", () => listBookingsFor(db, coupleSpaceId, bigTrip));
    await measure("A full wish list", () => listWishesFor(db, coupleSpaceId));
    await measure("A full letter box", () => listLettersFor(db, actor));
    await measure("The next letter, for the home page", () => nextLetterFor(db, actor));
    await measure("Rows for the trip on the phone", () => readTripToSaveFor(db, coupleSpaceId, bigTrip, { withBookings: true }));
    await measure("Rows for the download", () => readBookFor(db, actor));

    console.log(`\nWhole pages from ${SERVER}:`);
    // The same token as in features/auth/session.ts. The name depends on how the server was built.
    const token = await new SignJWT({ version: 0 }).setProtectedHeader({ alg: "HS256" }).setSubject(actor.userId).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(SESSION_SECRET));
    const cookie = `session=${token}; __Host-session=${token}`;
    await measurePage("Home", "/", cookie);
    await measurePage("Gallery, page 1", "/gallery", cookie);
    await measurePage("Gallery, page 20", `/gallery?cursor=${cursor}`, cookie);
    await measurePage("Gallery, what both love", "/gallery?hearts=both", cookie);
    await measurePage("Trip with 300 photos", `/trips/${bigTrip}`, cookie);
    await measurePage("Gallery of that trip", `/gallery?trip=${bigTrip}`, cookie);
    await measurePage("Tidying its photos", `/trips/${bigTrip}/photos`, cookie);
    await measurePage("The year of all these photos", `/years/${YEAR}`, cookie);
    await measurePage("The book of that year", `/years/${YEAR}/book`, cookie);
    await measurePage("All bookings it can have", `/trips/${bigTrip}/bookings`, cookie);
    await measurePage("A full wish list", "/places/wishes", cookie);
    await measurePage("A full letter box", "/letters", cookie);
    await measurePage("Planning a trip with it", `/trips/${bigTrip}/plan?add`, cookie);
    for (const [what, query] of [["", ""], [", with its bookings", `?${WITH_BOOKINGS}=true`]]) {
      const copy = await request("POST", `/api/saved-trip/${bigTrip}${query}`, cookie);
      console.log(`That trip for the phone${what}: status ${copy.status}, ${copy.ms.toFixed(0)} ms, ${kB(copy.bytes)}`);
    }
    const zip = await request("POST", `/api/export?block=${(await blocksFor(db, coupleSpaceId))[0]}`, cookie);
    console.log(`Download, part 1: status ${zip.status}, ${zip.ms.toFixed(0)} ms, ${kB(zip.bytes)}`);
    if (process.argv.includes("--keep")) console.log(`\nKept. Cookie: ${cookie}`);
  } finally {
    if (!process.argv.includes("--keep")) {
      const start = performance.now();
      await leaveBookFor(db, partner, { alone: false, deleteMyPhotos: false });
      await leaveBookFor(db, actor, { alone: true, deleteMyPhotos: false });
      const { deleted, failed } = await deleteMarkedFiles(db, storage);
      console.log(`\nDeleted the book again: ${(performance.now() - start).toFixed(0)} ms, ${deleted} files, ${failed} failed`);
    }
    await db.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
