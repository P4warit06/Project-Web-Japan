// Tells visitors apart for rate limits on routes that work without signing in. An IP address is
// personal data, so only a keyed hash of it leaves this function: useless without our secret.
import { createHmac } from "node:crypto";

/** On Vercel `x-forwarded-for` is set by Vercel itself and cannot be faked by the visitor
 *  (https://vercel.com/docs/headers/request-headers). Behind another host, check that first. */
export function clientKey(request: Request, secret = process.env.SESSION_SECRET): string {
  if (!secret) throw new Error("SESSION_SECRET is not set (see .env.example).");
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  return createHmac("sha256", secret).update(`client:${ip}`).digest("base64url");
}
