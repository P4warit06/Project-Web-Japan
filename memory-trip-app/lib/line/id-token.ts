// Asks LINE whether an ID token is real. Only then do we know who someone is: a browser can send anything.
// https://developers.line.biz/en/reference/line-login/#verify-id-token
import { z } from "zod";

const VERIFY_URL = "https://api.line.me/oauth2/v2.1/verify";
const ISSUER = "https://access.line.me";
const TIME_LIMIT_MS = 5_000;

export type LinePerson = {
  lineUserId: string;
  /** Missing when the LIFF app does not have the scope "profile". */
  name?: string;
};

export type IdTokenCheck =
  | { ok: true; person: LinePerson }
  /** "invalid" also means expired: a token lives one hour. */
  | { ok: false; reason: "invalid" | "unreachable" };

export type CheckIdToken = (idToken: string, channelId: string) => Promise<IdTokenCheck>;

// LINE has checked all of this already. We check again, so that a wrong or changed answer lets nobody in.
const claimsFor = (channelId: string) =>
  z.object({
    iss: z.literal(ISSUER),
    aud: z.literal(channelId),
    exp: z.number().refine((seconds) => seconds * 1000 > Date.now()),
    sub: z.string().regex(/^U[0-9a-f]{32}$/),
    name: z.string().optional(),
  });

export async function checkIdToken(
  idToken: string,
  channelId: string,
  fetcher: typeof fetch = fetch,
): Promise<IdTokenCheck> {
  let answer: unknown;
  try {
    const res = await fetcher(VERIFY_URL, {
      method: "POST",
      body: new URLSearchParams({ id_token: idToken, client_id: channelId }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIME_LIMIT_MS),
    });
    if (res.status === 429 || res.status >= 500) return { ok: false, reason: "unreachable" };
    if (!res.ok) return { ok: false, reason: "invalid" };
    answer = await res.json();
  } catch {
    return { ok: false, reason: "unreachable" }; // no connection, too slow, or not JSON
  }
  const claims = claimsFor(channelId).safeParse(answer);
  if (!claims.success) return { ok: false, reason: "invalid" };
  return { ok: true, person: { lineUserId: claims.data.sub, name: claims.data.name } };
}
