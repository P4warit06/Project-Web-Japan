// Tells callers apart for rate limits without storing who they are. An IP address or a LINE user
// ID is personal data, so only a keyed hash of it is used: worthless without our secret.
import { createHmac } from "node:crypto";

/** `kind` keeps values of different kinds apart, e.g. "ip" and "line-user". */
export function hashedKey(kind: string, value: string, secret = process.env.SESSION_SECRET): string {
  if (!secret) throw new Error("SESSION_SECRET is not set (see .env.example).");
  return createHmac("sha256", secret).update(`${kind}:${value}`).digest("base64url");
}

/** One key per IP address. On Vercel `x-forwarded-for` is set by Vercel itself and cannot be faked
 *  by the visitor (https://vercel.com/docs/headers/request-headers). Check that for another host. */
export function clientKey(request: Request, secret?: string): string {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  return hashedKey("ip", ip, secret);
}
