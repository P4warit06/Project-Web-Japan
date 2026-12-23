// Signing out must end the session, not only remove the cookie: a copy of the cookie may be anywhere.
import { SignJWT } from "jose";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { logoutAction } from "@/features/auth/actions";
import { getCurrentUser } from "@/features/auth/dal";
import { createSession, readSession } from "@/features/auth/session";
import { SESSION_COOKIE } from "@/lib/security/session-cookie";
import { resetDb, seedTwoCouples, testDb } from "./support/db";

const SECRET = "a secret for the tests, 32 characters";
/** The cookies of the browser that is asking. */
const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("@/lib/db", async () => ({ db: (await import("./support/db")).testDb() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
    delete: ({ name }: { name: string }) => jar.delete(name),
  }),
}));

const db = testDb();
let alex: string;
let other: string;

beforeEach(async () => {
  vi.stubEnv("SESSION_SECRET", SECRET);
  jar.clear();
  await resetDb(db);
  const s = await seedTwoCouples(db);
  [alex, other] = [s.a.user.id, s.b.user.id];
});

/** Signs in on one device and gives its cookie. */
async function signIn(userId: string): Promise<string> {
  await createSession(userId);
  return jar.get(SESSION_COOKIE)!;
}
const whoIs = async (cookie: string) => {
  jar.set(SESSION_COOKIE, cookie);
  return (await getCurrentUser())?.id ?? null;
};
const signOut = async (cookie: string) => {
  jar.set(SESSION_COOKIE, cookie);
  await expect(logoutAction()).rejects.toMatchObject({ digest: expect.stringContaining("/login?out=1") });
};
const token = (claims: object, secret = SECRET) =>
  new SignJWT({ ...claims }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(new TextEncoder().encode(secret));

describe("the session", () => {
  it("belongs to the person who signed in", async () => {
    expect(await whoIs(await signIn(alex))).toBe(alex);
  });

  it("ends with signing out: here, on other devices and for a copied cookie, but not for anybody else", async () => {
    const [phone, computer, stranger] = [await signIn(alex), await signIn(alex), await signIn(other)];
    await signOut(phone);
    expect(jar.has(SESSION_COOKIE)).toBe(false);
    expect([await whoIs(phone), await whoIs(computer), await whoIs(stranger)]).toEqual([null, null, other]);
  });

  it("can be started again afterwards, and an old cookie cannot end the new one", async () => {
    const old = await signIn(alex);
    await signOut(old);
    const fresh = await signIn(alex);
    await signOut(old);
    expect([await whoIs(old), await whoIs(fresh)]).toEqual([null, alex]);
  });

  it("does not accept a token without the number, with a wrong one, or signed by somebody else", async () => {
    const sub = alex;
    for (const cookie of [await token({ sub }), await token({ sub, version: "0" }), await token({ sub, version: 1 }), await token({ sub, version: 0 }, "x".repeat(32)), "nonsense"]) {
      expect(await whoIs(cookie)).toBeNull();
    }
    expect(await whoIs(await token({ sub, version: 0 }))).toBe(alex);
  });

  it("is gone when the person is", async () => {
    const cookie = await signIn(alex);
    await db.user.delete({ where: { id: alex } });
    expect(await whoIs(cookie)).toBeNull();
    expect(await readSession()).toEqual({ userId: alex, version: 0 }); // the signature alone still looks fine
  });
});
