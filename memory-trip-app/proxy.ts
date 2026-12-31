// Runs before every page and API request: sends people without a session to the login page, and gives every
// page its Content-Security-Policy.
// The session check is only optimistic ("is there a session cookie?"). It does NOT prove the session is
// valid. Real authorization happens in features/auth/dal.ts (requireMember) on every request.
// Next 16 renamed middleware -> proxy: node_modules/next/dist/docs/01-app/01-getting-started/16-proxy.md
import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { contentSecurityPolicy } from "@/lib/security/csp";
import { SESSION_COOKIE } from "@/lib/security/session-cookie";

const LOGIN_PATH = "/login";

// Reachable without a session. Each of these proves by itself who is calling.
const PUBLIC_PATHS: ReadonlySet<string> = new Set([
  LOGIN_PATH,
  "/api/auth/line", // checks the ID token with LINE
  "/api/line/webhook", // checks LINE's signature on every call
  "/api/cron/cleanup", // checks CRON_SECRET
]);

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isApi = pathname.startsWith("/api/");
  const hasCookie = request.cookies.has(SESSION_COOKIE);

  if (!hasCookie && !PUBLIC_PATHS.has(pathname) && !isServerAction(request)) {
    // A script calling the API cannot use a login page: give it an error it can show.
    if (isApi && !opensPage(request)) return NextResponse.json({ ok: false, error: "errors.signedOut", status: 401 }, { status: 401 });
    // 303 after the download form: go on with GET, do not send the form to the login page.
    return NextResponse.redirect(new URL(LOGIN_PATH, request.url), isApi ? 303 : 307);
  }
  if (isApi) return NextResponse.next();
  if (pathname === LOGIN_PATH && isBackgroundRead(request)) return openAsNewPage();
  return pageWithPolicy(request);
}

/** Next.js reads the nonce from the policy in the REQUEST and puts it on its scripts; the browser obeys the
 *  policy in the response. https://nextjs.org/docs/app/guides/content-security-policy */
function pageWithPolicy(request: NextRequest) {
  const policy = contentSecurityPolicy({
    nonce: randomBytes(16).toString("base64"),
    isLoginPage: request.nextUrl.pathname === LOGIN_PATH,
    isDev: process.env.NODE_ENV === "development",
  });
  const headers = new Headers(request.headers);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  if (hasSignedOut(request)) response.headers.set("Clear-Site-Data", '"cache", "storage"');
  return response;
}

/** The page after signing out or leaving. The browser then throws away what it has kept of this site: photos
 *  and the trip saved on the phone. Not for a link to that address that somebody signed in is sent.
 *  https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Clear-Site-Data */
const hasSignedOut = ({ nextUrl, cookies }: NextRequest) =>
  nextUrl.pathname === LOGIN_PATH && nextUrl.searchParams.has("out") && !cookies.has(SESSION_COOKIE);

/** A form of ours, sent by React. Its action checks the session and answers in a way React understands; a
 *  redirect from here would only end in an error. Example: signed out in another tab, then pressed Save. */
const isServerAction = (request: NextRequest) => request.headers.has("next-action");

/** A person following a link or sending a plain form, so the answer fills the window. */
const opensPage = (request: NextRequest) => request.headers.get("sec-fetch-mode") === "navigate";

/** The router fetching a page to show it without a page load (not a form, which is a POST). */
const isBackgroundRead = (request: NextRequest) =>
  request.method === "GET" && request.headers.get("sec-fetch-dest") === "empty";

/** A page keeps the policy it was loaded with while the router swaps its content. The login page needs its
 *  own (it talks to LINE), so the router gets an empty answer and then loads the address as a new page.
 *  That also empties the memory of the pages seen before signing out. */
const openAsNewPage = () => new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });

export const config = {
  // Everything but the app's own static files, the same for everybody. A page left out here would have no policy.
  matcher: ["/((?!_next/static/|(?:icon\\.svg|apple-icon\\.png|app-icon-[a-z0-9]+\\.png|manifest\\.webmanifest|sw\\.js)$).*)"],
};
