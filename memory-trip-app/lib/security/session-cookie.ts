// The one definition of the session cookie, used by features/auth/session.ts and proxy.ts.
//
// The "__Host-" prefix is a promise the browser checks: it refuses such a cookie unless it is
// Secure, belongs to this exact host and to the whole site. So another site on the same parent
// domain (every *.vercel.app project is one) cannot plant its own session here.
// https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie#cookie_prefixes
const production = process.env.NODE_ENV === "production";

export const SESSION_COOKIE = production ? "__Host-session" : "session";

/** Needed for deleting too: the browser ignores a "__Host-" cookie header that lacks them. */
export const SESSION_COOKIE_OPTIONS = { httpOnly: true, secure: production, sameSite: "lax", path: "/" } as const;
