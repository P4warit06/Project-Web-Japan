// The saved trip in this browser: keep it, look at it, wipe it. For Client Components only.
import type { MessageKey } from "@/lib/i18n";
import { COPY_CACHE, COPY_END, COPY_HEADER, COPY_PATH, isTooOld, unpackCopy, WITH_BOOKINGS, type SavedCopy } from "./types";

/** The browser inside LINE has no page to open without internet, even where it could keep one. */
export const canKeepCopy = (): boolean => "serviceWorker" in navigator && "caches" in window && !/\bLine\//.test(navigator.userAgent);

export async function readCopy(): Promise<SavedCopy | null> {
  try {
    const header = (await caches.match(COPY_PATH, { cacheName: COPY_CACHE }))?.headers.get(COPY_HEADER);
    return header ? unpackCopy(header) : null;
  } catch {
    return null; // not over https, or a private window that keeps nothing
  }
}

/** Leaves nothing of it in the browser. */
export async function wipeCopy(): Promise<void> {
  try {
    await caches.delete(COPY_CACHE);
    await (await navigator.serviceWorker.getRegistration("/"))?.unregister();
  } catch {} // then there was nothing
}

/** The copy belongs to the person who saved it, for 30 days. If it does not say whose it is, it goes as well.
 *  `userId`: who is signed in now, null for nobody. */
export async function guardCopy(userId: string | null): Promise<void> {
  if (!(await hasCopy())) return;
  const copy = await readCopy();
  if (!copy || copy.userId !== userId || isTooOld(copy)) await wipeCopy();
}

async function hasCopy(): Promise<boolean> {
  try {
    return await caches.has(COPY_CACHE);
  } catch {
    return false;
  }
}

export type KeepResult = { copy: SavedCopy } | { error: MessageKey };

/** Takes the place of the copy that was there. If anything fails, that one stays. */
export async function keepCopy(tripId: string, withBookings = false): Promise<KeepResult> {
  try {
    const answer = await fetch(`/api/saved-trip/${encodeURIComponent(tripId)}?${WITH_BOOKINGS}=${withBookings}`, { method: "POST" });
    const header = answer.headers.get(COPY_HEADER);
    if (!answer.ok || !header) return { error: ((await answer.json()) as { error: MessageKey }).error };
    const page = await answer.blob(); // not as text: with tickets in it that can take a lot of a phone's memory
    if ((await page.slice(-COPY_END.length).text()) !== COPY_END) return { error: "saved.failed" };

    await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
    const cache = await caches.open(COPY_CACHE);
    await cache.put(COPY_PATH, new Response(page, { headers: headersToKeep(answer) }));
    await navigator.serviceWorker.ready;
    // Asks the browser not to throw it away when the phone is full. It may say no.
    void navigator.storage?.persist?.().catch(() => {});
    // Not what we have sent, but what is there now: nobody should fly with a copy that does not exist.
    const copy = await readCopy();
    return copy ? { copy } : { error: "saved.failed" };
  } catch {
    return { error: "saved.failed" };
  }
}

/** With the page goes its Content-Security-Policy. How the answer was packed for the way is over. */
function headersToKeep({ headers }: Response): Headers {
  const kept = new Headers();
  for (const name of ["Content-Type", "Content-Security-Policy", "X-Content-Type-Options", COPY_HEADER]) kept.set(name, headers.get(name)!);
  return kept;
}
