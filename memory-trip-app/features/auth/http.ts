// POST /api/auth/line as a plain function with injected dependencies (see chat/http.ts). The browser
// sends the ID token it got from LINE, never a user id: who someone is, only LINE's server tells us.
// Tokens, invite codes and LINE user IDs are never written to the log.
import { z } from "zod";
import { recordAudit } from "@/features/audit/core";
import { isWaitingForYes, redeemInvite } from "@/features/invite/core";
import type { Db } from "@/lib/db-client";
import type { MessageKey } from "@/lib/i18n";
import type { CheckIdToken, LinePerson } from "@/lib/line/id-token";
import { clientKey, hashedKey } from "@/lib/security/client-key";
import { isSameOrigin } from "@/lib/security/origin";
import type { RateLimiter } from "@/lib/security/rate-limit";
import type { LineLoginConfig } from "./line-config";
import { memberByLineId, type CurrentUser } from "./members";
import type { LineLoginResponse } from "./types";

export type LineLoginDeps = {
  db: Db;
  /** Null when signing in with LINE is not set up. */
  config: LineLoginConfig | null;
  checkIdToken: CheckIdToken;
  createSession: (userId: string) => Promise<void>;
  /** Sign-ins per network address. */
  loginLimiter: RateLimiter;
  /** Tries with an invite code, per LINE user and per network address. */
  codeLimiter: RateLimiter;
};

// An ID token is about 1 KB.
const MAX_BODY_BYTES = 8 * 1024;
const bodySchema = z.object({
  idToken: z.string().min(1).max(4096),
  inviteCode: z.string().max(40).optional(),
});

const json = (body: LineLoginResponse, status: number) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const fail = (error: MessageKey, status: number) => json({ ok: false, error, status }, status);

/** The checked body, or the refusal. Other formats and oversized bodies are refused before reading them. */
async function readBody(request: Request): Promise<z.infer<typeof bodySchema> | Response> {
  if (!/^application\/json\b/i.test(request.headers.get("content-type") ?? "")) return fail("errors.invalid", 415);
  const declared = Number(request.headers.get("content-length"));
  if (!Number.isFinite(declared) || declared <= 0) return fail("errors.invalid", 411);
  if (declared > MAX_BODY_BYTES) return fail("errors.tooLong", 413);
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  return parsed.success ? parsed.data : fail("errors.invalid", 400);
}

/** The code was right, but the other person has not said "yes" yet. */
const waiting = () => fail("login.asked", 202);

/** Lets a person in who is in no book yet, or says why not. Without a code nothing about them is stored. */
async function join(
  deps: LineLoginDeps,
  person: LinePerson,
  inviteCode: string | undefined,
  client: string,
): Promise<CurrentUser | Response> {
  if (await isWaitingForYes(deps.db, person.lineUserId)) return waiting();
  if (!inviteCode) return fail("login.notMember", 403);
  const tries = [client, hashedKey("line-user", person.lineUserId)].map((key) => deps.codeLimiter.allow(key));
  if ((await Promise.all(tries)).includes(false)) return fail("login.tooMany", 429);
  // The LIFF app lacks the scope "profile". Better to stop here than to have a nameless person in the book.
  if (person.name === undefined) return fail("login.notSetUp", 503);
  const { lineUserId, name } = person;
  const result = await redeemInvite(deps.db, inviteCode, { lineUserId, name });
  if (result === "asked") return waiting();
  return result ?? fail("login.wrongCode", 403);
}

export async function handleLineLogin(request: Request, deps: LineLoginDeps): Promise<Response> {
  if (!isSameOrigin(request)) return fail("errors.invalid", 403);
  const body = await readBody(request);
  if (body instanceof Response) return body;
  if (!deps.config) return fail("login.notSetUp", 503);

  try {
    const client = clientKey(request);
    if (!(await deps.loginLimiter.allow(client))) return fail("login.tooMany", 429);

    const check = await deps.checkIdToken(body.idToken, deps.config.channelId);
    if (!check.ok) return check.reason === "invalid" ? fail("login.expired", 401) : fail("login.unreachable", 503);

    let member = await memberByLineId(deps.db, check.person.lineUserId);
    if (member) {
      const { id: userId, coupleSpaceId } = member;
      await recordAudit(deps.db, { coupleSpaceId, userId, action: "auth.login" });
    } else {
      const joined = await join(deps, check.person, body.inviteCode, client);
      if (joined instanceof Response) return joined;
      member = joined;
    }
    await deps.createSession(member.id);
    return json({ ok: true }, 200);
  } catch (err) {
    // The name only: the message of a database error can quote the values it was given.
    console.error("line login failed:", err instanceof Error ? err.name : "unknown error");
    return fail("errors.generic", 500);
  }
}
