import "server-only";
// The session: a signed JWT in an HttpOnly cookie. It holds only the user id and the person's session
// number. Membership and the number are compared with the database on every request (members.ts), so
// removing a member and signing out both take effect immediately, for copies of the cookie as well.
// Pattern: node_modules/next/dist/docs/01-app/02-guides/authentication.md
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { SESSION_COOKIE, SESSION_COOKIE_OPTIONS } from "@/lib/security/session-cookie";

/** What a cookie claims. True only if the database still has the same number for this person. */
export type Session = { userId: string; version: number };

const MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

function secretKey(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      "SESSION_SECRET must be set to a random string of at least 32 characters (see .env.example).",
    );
  }
  return new TextEncoder().encode(secret);
}

export async function createSession(userId: string): Promise<void> {
  const { sessionVersion: version } = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: { sessionVersion: true },
  });
  const token = await new SignJWT({ version })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SECONDS}s`)
    .sign(secretKey());

  (await cookies()).set(SESSION_COOKIE, token, { ...SESSION_COOKIE_OPTIONS, maxAge: MAX_AGE_SECONDS });
}

/** What a correctly signed, unexpired cookie says, otherwise null. */
export async function readSession(): Promise<Session | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), {
      algorithms: ["HS256"],
    });
    const { sub: userId, version } = payload;
    return typeof userId === "string" && typeof version === "number" ? { userId, version } : null;
  } catch {
    return null; // bad signature, expired, or malformed
  }
}

/** Ends all sessions of a person, on every device: the number in their cookies is no longer the right one. */
export async function endSessions(userId: string): Promise<void> {
  await db.user.updateMany({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } });
}

/** Removes the cookie from this browser. */
export async function deleteSession(): Promise<void> {
  (await cookies()).delete({ name: SESSION_COOKIE, ...SESSION_COOKIE_OPTIONS });
}
