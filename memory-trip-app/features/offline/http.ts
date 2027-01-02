// POST /api/saved-trip/{tripId}, written as a plain function with injected dependencies so it can be tested
// without Next.js. Answers with the page that the browser keeps (copy.ts), or with a reason as JSON.
// `?bookings=true`: also with the bookings and their tickets. Nobody gets them onto a phone without asking for it.
import type { CurrentUser } from "@/features/auth/dal";
import { idField } from "@/features/common/form";
import type { Db } from "@/lib/db-client";
import { createT } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { formatMoment } from "@/components/format";
import { isSameOrigin } from "@/lib/security/origin";
import type { RateLimiter } from "@/lib/security/rate-limit";
import type { StorageProvider } from "@/lib/storage/types";
import { readTripToSaveFor } from "./core";
import { savedPage } from "./page";
import { PAGE_POLICY } from "./style";
import { COPY_HEADER, packCopy, WITH_BOOKINGS } from "./types";

export type SaveTripDeps = {
  getUser: () => Promise<CurrentUser | null>;
  getLocale: () => Promise<Locale>;
  /** Of the person who asks, as an IANA name. */
  getTimeZone: () => Promise<string>;
  db: Db;
  storage: StorageProvider;
  limiter: RateLimiter;
};

const fail = (error: string, status: number) => Response.json({ ok: false, error, status }, { status, headers: { "Cache-Control": "no-store" } });

export async function handleSaveTrip(request: Request, tripId: string, deps: SaveTripDeps): Promise<Response> {
  if (!isSameOrigin(request)) return fail("errors.invalid", 403);
  const user = await deps.getUser();
  if (!user) return fail("errors.signedOut", 401);
  if (!idField.safeParse(tripId).success) return fail("errors.notFound", 404);
  if (!(await deps.limiter.allow(user.id))) return fail("saved.tooMany", 429);

  const withBookings = new URL(request.url).searchParams.get(WITH_BOOKINGS) === "true";
  const [saved, locale, timeZone] = await Promise.all([
    readTripToSaveFor(deps.db, user.coupleSpaceId, tripId, { withBookings }),
    deps.getLocale(),
    deps.getTimeZone(),
  ]);
  if (!saved) return fail("errors.notFound", 404);

  const now = new Date();
  const pieces = savedPage(saved, {
    readFile: (key) => deps.storage.get(key),
    t: createT(locale),
    locale,
    savedAt: formatMoment(now, locale, timeZone),
  });
  return new Response(toStream(pieces), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": PAGE_POLICY,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store", // the browser keeps it where it can be wiped, not among its other files
      [COPY_HEADER]: packCopy({ tripId, title: saved.trip.title, userId: user.id, savedAt: now.toISOString(), withBookings: Boolean(saved.bookings?.length) }),
    },
  });
}

/** If a picture cannot be read because the storage is down, the answer breaks off, and the browser keeps what it had. */
function toStream(pieces: AsyncGenerator<string>): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    async pull(controller) {
      const { value, done } = await pieces.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(value));
    },
    async cancel() {
      await pieces.return(undefined);
    },
  });
}
