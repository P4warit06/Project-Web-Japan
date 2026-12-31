// The service worker: a script the browser keeps and asks before it loads a page of this app.
// https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API
// It does one thing: when a page cannot be loaded, it shows the trip that was saved on this phone. It stores
// nothing itself, and it is only here while there is such a copy (features/offline/copy.ts).
// The browser loads this file as it is, so it cannot import: these repeat features/offline/types.ts.
const COPY_CACHE = "saved-trip";
const COPY_PATH = "/saved";
const COPY_HEADER = "X-Saved-Trip";
const COPY_DAYS = 30;

/** How long a page may take before the copy is shown instead. In a train the phone often says that it has
 *  internet, but nothing arrives. */
const PATIENCE_MS = 8000;

self.addEventListener("install", () => self.skipWaiting());

// Lets the browser ask for the page while this script is still starting, so that it costs no time. (The pages
// left alone below are then asked for twice. They only read, and there are few of them.)
self.addEventListener("activate", (event) => event.waitUntil(self.registration.navigationPreload?.enable()));

self.addEventListener("fetch", (event) => {
  const { method, mode, url } = event.request;
  const { pathname } = new URL(url);
  // Only pages. Signing in and downloads have nothing to do with the copy.
  if (method !== "GET" || mode !== "navigate" || pathname === "/login" || pathname.startsWith("/api/")) return;
  event.respondWith(pathname === COPY_PATH ? copyFirst(event) : networkFirst(event));
});

const fromNetwork = async (event) => (await event.preloadResponse) ?? fetch(event.request);

async function copyFirst(event) {
  return (await readCopy()) ?? fromNetwork(event);
}

async function networkFirst(event) {
  const network = fromNetwork(event);
  const tooSlow = new Promise((resolve) => setTimeout(resolve, PATIENCE_MS));
  const page = await Promise.race([network, tooSlow]).catch(() => undefined);
  return page ?? (await readCopy()) ?? network;
}

async function readCopy() {
  const page = await caches.match(COPY_PATH, { cacheName: COPY_CACHE });
  if (!page) return undefined;
  const { savedAt } = JSON.parse(decodeURIComponent(page.headers.get(COPY_HEADER)));
  if (Date.now() - Date.parse(savedAt) < COPY_DAYS * 86_400_000) return page;
  await caches.delete(COPY_CACHE);
  await self.registration.unregister(); // nothing left to do here
  return undefined;
}
