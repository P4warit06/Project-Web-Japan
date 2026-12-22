// Optimistic check only: "is there a session cookie?". It does NOT prove the session is
// valid. Real authorization happens in features/auth/dal.ts (requireMember) on every request.
// Next 16 renamed middleware -> proxy: node_modules/next/dist/docs/01-app/01-getting-started/16-proxy.md
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/security/session-cookie";

// Reachable without a session. Each of these proves by itself who is calling.
const PUBLIC_PATHS: ReadonlySet<string> = new Set([
  "/login",
  "/api/auth/line", // checks the ID token with LINE
  "/api/line/webhook", // checks LINE's signature on every call
]);

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasCookie = request.cookies.has(SESSION_COOKIE);

  if (!hasCookie && !PUBLIC_PATHS.has(pathname)) {
    // A script calling the API cannot use a login page: give it an error it can show.
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ ok: false, error: "errors.signedOut", status: 401 }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  // Skip Next internals and files with an extension (favicon, images, fonts).
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
