import { handleLineLogin, type LineLoginDeps } from "@/features/auth/http";
import { lineLoginConfig } from "@/features/auth/line-config";
import { createSession } from "@/features/auth/session";
import { db } from "@/lib/db";
import { checkIdToken } from "@/lib/line/id-token";
import { DbRateLimiter } from "@/lib/security/shared-rate-limit";

const MINUTE_MS = 60_000;
const deps: Omit<LineLoginDeps, "config"> = {
  db,
  checkIdToken,
  createSession,
  loginLimiter: new DbRateLimiter(db, "line-login", 20, 5 * MINUTE_MS),
  codeLimiter: new DbRateLimiter(db, "invite-code", 5, 15 * MINUTE_MS),
};

export async function POST(request: Request) {
  return handleLineLogin(request, { ...deps, config: lineLoginConfig() });
}
