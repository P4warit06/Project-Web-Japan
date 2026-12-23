// POST /api/auth/line, through the real handler and the real token check. Only LINE is a stand-in.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { devLoginAction } from "@/features/auth/actions";
import { listDevUsers } from "@/features/auth/dal";
import { handleLineLogin, type LineLoginDeps } from "@/features/auth/http";
import { cancelInviteFor, confirmPartner, invitePartner, newCode, openBook } from "@/features/invite/core";
import { MemoryRateLimiter } from "@/lib/security/rate-limit";
import { addPartner, resetDb, seedTwoCouples, testDb } from "./support/db";
import { CHANNEL_ID, LIFF_ID, claims, fakeLine, lineId } from "./support/line";

// The demo sign-in brings its own database: give it the one of the tests.
vi.mock("@/lib/db", async () => ({ db: (await import("./support/db")).testDb() }));

const db = testDb();
const ALEX = lineId(1);
const STRANGER = lineId(2);
const THIRD = lineId(3);
let deps: LineLoginDeps;
let sessions: string[];
let alexId: string;
let bookId: string;
let log: ReturnType<typeof vi.spyOn>[];

const issued = {
  "alex-token": claims(ALEX, "Alex in LINE"),
  "stranger-token": claims(STRANGER, "Mali"),
  "third-token": claims(THIRD, "Third"),
  "nameless-token": { ...claims(STRANGER), name: undefined },
  "expired-token": { ...claims(ALEX), exp: 1 },
  "other-channel-token": { ...claims(ALEX), aud: "9999999999" },
};

beforeEach(async () => {
  vi.stubEnv("SESSION_SECRET", "a secret for the tests, 32 characters");
  await resetDb(db);
  const s = await seedTwoCouples(db);
  alexId = s.a.user.id;
  bookId = s.a.space.id;
  await db.user.update({ where: { id: alexId }, data: { lineUserId: ALEX } });
  sessions = [];
  deps = {
    db,
    config: { channelId: CHANNEL_ID, liffId: LIFF_ID },
    checkIdToken: fakeLine(issued),
    createSession: async (id) => void sessions.push(id),
    loginLimiter: new MemoryRateLimiter(100, 60_000),
    codeLimiter: new MemoryRateLimiter(100, 60_000),
  };
  log = (["log", "info", "warn", "error"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

type Opts = { origin?: string | null; type?: string; length?: string | null; ip?: string };
async function post(body: unknown, o: Opts = {}) {
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  const headers = new Headers({ host: "app.test", "content-type": o.type ?? "application/json", "x-forwarded-for": o.ip ?? "203.0.113.7" });
  if (o.origin !== null) headers.set("origin", o.origin ?? "http://app.test");
  if (o.length !== null) headers.set("content-length", o.length ?? String(Buffer.byteLength(raw)));
  const res = await handleLineLogin(new Request("http://app.test/api/auth/line", { method: "POST", headers, body: raw }), deps);
  expect(res.headers.get("cache-control")).toBe("no-store");
  const answer = await res.json();
  return [res.status, answer.ok ? "ok" : answer.error];
}
const actor = () => ({ userId: alexId, coupleSpaceId: bookId });
const partnerCode = async () => (await invitePartner(db, actor()))!.code;
/** Alex says "yes, that is my partner". */
const sayYes = async () => confirmPartner(db, actor(), (await db.invite.findFirstOrThrow({ where: { coupleSpaceId: bookId } })).id);
/** Everything the database knows, to look for what must not be in there. */
const stored = async () =>
  JSON.stringify(await Promise.all([db.user.findMany(), db.coupleMember.findMany(), db.auditLog.findMany(), db.rateLimit.findMany(), db.invite.findMany()]));

describe("a member", () => {
  it("gets a session, and the sign-in is in the audit log", async () => {
    expect(await post({ idToken: "alex-token" })).toEqual([200, "ok"]);
    expect(sessions).toEqual([alexId]);
    expect(await db.auditLog.findMany({ select: { action: true, userId: true } })).toEqual([{ action: "auth.login", userId: alexId }]);
  });

  it("keeps the name from the book, and does not use up a code that is sent along", async () => {
    const inviteCode = await partnerCode();
    expect(await post({ idToken: "alex-token", inviteCode })).toEqual([200, "ok"]);
    expect((await db.user.findUniqueOrThrow({ where: { id: alexId } })).displayName).toBe("User A");
    expect((await db.invite.findFirstOrThrow()).usedAt).toBeNull();
  });
});

describe("a stranger", () => {
  it("gets a no, and nothing about them is stored", async () => {
    const before = await stored();
    expect(await post({ idToken: "stranger-token" })).toEqual([403, "login.notMember"]);
    expect(sessions).toEqual([]);
    expect(await stored()).toBe(before);
  });

  it("cannot claim to be someone else: ids in the request are ignored", async () => {
    expect(await post({ idToken: "stranger-token", userId: alexId, lineUserId: ALEX, sub: ALEX })).toEqual([403, "login.notMember"]);
    expect(await post({ userId: alexId })).toEqual([400, "errors.invalid"]);
    expect(sessions).toEqual([]);
  });
});

describe("tokens", () => {
  it("401 for a forged token, an expired one and one for another channel", async () => {
    for (const idToken of ["forged-token", "expired-token", "other-channel-token"]) {
      expect(await post({ idToken })).toEqual([401, "login.expired"]);
    }
    expect(sessions).toEqual([]);
  });

  it("503 when LINE does not answer, or is not set up", async () => {
    deps.checkIdToken = async () => ({ ok: false, reason: "unreachable" });
    expect(await post({ idToken: "alex-token" })).toEqual([503, "login.unreachable"]);
    deps.config = null;
    expect(await post({ idToken: "alex-token" })).toEqual([503, "login.notSetUp"]);
    expect(sessions).toEqual([]);
  });
});

describe("the request", () => {
  it("403 without an Origin header or from another site (login CSRF)", async () => {
    expect((await post({ idToken: "alex-token" }, { origin: null }))[0]).toBe(403);
    expect((await post({ idToken: "alex-token" }, { origin: "https://evil.example" }))[0]).toBe(403);
    expect(sessions).toEqual([]);
  });

  it("refuses wrong formats and sizes without asking LINE", async () => {
    const ask = vi.fn(deps.checkIdToken);
    deps.checkIdToken = ask;
    expect((await post("idToken=x", { type: "application/x-www-form-urlencoded" }))[0]).toBe(415);
    expect((await post({ idToken: "x" }, { length: null }))[0]).toBe(411);
    expect((await post({ idToken: "x" }, { length: "9000" }))[0]).toBe(413);
    for (const bad of ["{not json", {}, null, { idToken: "" }, { idToken: 5 }, { idToken: "x".repeat(5000) }, { idToken: "x", inviteCode: 5 }, { idToken: "x", inviteCode: "x".repeat(41) }]) {
      expect((await post(bad))[0]).toBe(400);
    }
    expect(ask).not.toHaveBeenCalled();
  });

  it("429 after too many sign-ins from one address, before LINE is asked", async () => {
    deps.loginLimiter = new MemoryRateLimiter(1, 60_000);
    const ask = vi.fn(deps.checkIdToken);
    deps.checkIdToken = ask;
    expect(await post({ idToken: "alex-token" })).toEqual([200, "ok"]);
    expect(await post({ idToken: "alex-token" })).toEqual([429, "login.tooMany"]);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(await post({ idToken: "alex-token" }, { ip: "203.0.113.8" })).toEqual([200, "ok"]);
  });
});

describe("joining with a code", () => {
  it("asks the inviter first, and lets the partner in after the yes", async () => {
    const asked = [202, "login.asked"];
    const inviteCode = await partnerCode();
    expect(await post({ idToken: "stranger-token", inviteCode })).toEqual(asked);
    expect(await post({ idToken: "stranger-token", inviteCode })).toEqual(asked); // a second tap
    expect(await post({ idToken: "stranger-token" })).toEqual(asked); // looking again later
    expect(sessions).toEqual([]);
    expect(await db.user.count({ where: { lineUserId: STRANGER } })).toBe(0);

    expect(await sayYes()).toBe(true);
    expect(await post({ idToken: "stranger-token" })).toEqual([200, "ok"]);
    const user = await db.user.findUniqueOrThrow({ where: { lineUserId: STRANGER }, include: { memberships: true } });
    expect(user).toMatchObject({ displayName: "Mali", memberships: [{ role: "partner" }] });
    expect(sessions).toEqual([user.id]);
  });

  it("after a no, the person is a stranger again and nothing about them is left", async () => {
    expect((await post({ idToken: "stranger-token", inviteCode: await partnerCode() }))[0]).toBe(202);
    expect(await stored()).toContain(STRANGER);
    await cancelInviteFor(db, bookId);
    expect(await stored()).not.toContain(STRANGER);
    expect(await post({ idToken: "stranger-token" })).toEqual([403, "login.notMember"]);
  });

  it("lets the first person of a new book in as its owner", async () => {
    await resetDb(db);
    const { code } = (await openBook(db, "Our trips"))!;
    expect(await post({ idToken: "stranger-token", inviteCode: code })).toEqual([200, "ok"]);
    expect(await db.coupleSpace.findFirst()).toMatchObject({ ownerId: sessions[0] });
  });

  it("gives the same answer for a wrong, a used and an expired code, and for a third person", async () => {
    const no = [403, "login.wrongCode"];
    const used = await partnerCode();
    expect(await post({ idToken: "third-token", inviteCode: newCode() })).toEqual(no);
    expect((await post({ idToken: "stranger-token", inviteCode: used }))[0]).toBe(202);
    expect(await post({ idToken: "third-token", inviteCode: used })).toEqual(no);
    await db.invite.updateMany({ data: { usedAt: null, expiresAt: new Date(0) } });
    expect(await post({ idToken: "third-token", inviteCode: used })).toEqual(no);
    // A code that is still good, for a book that is full in the meantime:
    await addPartner(db, bookId);
    await db.invite.updateMany({ data: { expiresAt: new Date(Date.now() + 60_000) } });
    expect(await post({ idToken: "third-token", inviteCode: used })).toEqual(no);
    expect(await stored()).not.toContain(THIRD);
    expect(sessions).toEqual([]);
  });

  it("one code is for one of two people who use it at the same moment", async () => {
    const inviteCode = await partnerCode();
    const answers = await Promise.all(["stranger-token", "third-token"].map((idToken) => post({ idToken, inviteCode })));
    expect(answers.map(([status]) => status).sort()).toEqual([202, 403]);
    expect(sessions).toEqual([]);
  });

  it("429 after too many codes, per LINE user and per address, even if the next one is right", async () => {
    const inviteCode = await partnerCode();
    const tooMany = [429, "login.tooMany"];
    deps.codeLimiter = new MemoryRateLimiter(2, 60_000);
    for (const ip of ["203.0.113.1", "203.0.113.2"]) await post({ idToken: "stranger-token", inviteCode: "wrong" }, { ip });
    expect(await post({ idToken: "stranger-token", inviteCode }, { ip: "203.0.113.3" })).toEqual(tooMany); // same person
    await post({ idToken: "third-token", inviteCode: "wrong" }, { ip: "203.0.113.3" });
    expect(await post({ idToken: "third-token", inviteCode }, { ip: "203.0.113.3" })).toEqual(tooMany); // same address
  });

  it("stops when LINE gives no name (scope missing), before the code is used up", async () => {
    const inviteCode = await partnerCode();
    expect(await post({ idToken: "nameless-token", inviteCode })).toEqual([503, "login.notSetUp"]);
    expect((await post({ idToken: "stranger-token", inviteCode }))[0]).toBe(202);
  });
});

describe("secrets", () => {
  it("no token, code or LINE ID in the log or in the counters, not even when the database fails", async () => {
    const inviteCode = await partnerCode();
    const secrets = [inviteCode, inviteCode.replaceAll("-", ""), "stranger-token", STRANGER, "203.0.113.7", "Mali"];
    await post({ idToken: "stranger-token", inviteCode: "wrong" });
    const real = deps.db;
    deps.db = { ...real, coupleMember: { findFirst: () => Promise.reject(new Error(secrets.join(" "))) } } as unknown as typeof db;
    expect(await post({ idToken: "stranger-token", inviteCode })).toEqual([500, "errors.generic"]);
    const logged = JSON.stringify(log.flatMap((spy) => spy.mock.calls));
    expect(logged).toContain("line login failed:");
    for (const secret of secrets) {
      expect(logged).not.toContain(secret);
      expect(await stored()).not.toContain(secret);
    }
    expect(sessions).toEqual([]);
  });
});

describe("the demo sign-in", () => {
  it("does not exist in Production, whatever ALLOW_DEV_LOGIN says", async () => {
    expect(await listDevUsers()).toHaveLength(2);
    vi.stubEnv("ALLOW_DEV_LOGIN", "true");
    vi.stubEnv("VERCEL_ENV", "production");
    expect(await listDevUsers()).toEqual([]);
    const form = new FormData();
    form.set("userId", alexId);
    expect(await devLoginAction({ ok: false }, form)).toEqual({ ok: false, formError: "errors.invalid" });
  });
});
