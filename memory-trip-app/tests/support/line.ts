// A stand-in for LINE's "verify ID token" endpoint. It answers like the real one does according to
// https://developers.line.biz/en/reference/line-login/#verify-id-token
import { checkIdToken } from "@/lib/line/id-token";

export const CHANNEL_ID = "1234567890";
export const LIFF_ID = `${CHANNEL_ID}-AbcdEfgh`;

/** A LINE user ID: "U" and 32 hex digits. */
export const lineId = (n: number) => `U${n.toString(16).padStart(32, "0")}`;

export function claims(sub: string, name: string | undefined = "Mali") {
  return { iss: "https://access.line.me", sub, aud: CHANNEL_ID, exp: Math.floor(Date.now() / 1000) + 3600, iat: 0, name };
}

const refuse = (error_description: string) => Response.json({ error: "invalid_request", error_description }, { status: 400 });

/** `issued` = the tokens LINE has given out and what is in them. Everything else is a forgery. */
export function fakeLine(issued: Record<string, object>) {
  const fetcher = async (_url: unknown, init?: RequestInit) => {
    const form = init?.body as URLSearchParams;
    const found = issued[form.get("id_token") ?? ""] as { aud?: string; exp?: number } | undefined;
    if (!found) return refuse("Invalid IdToken.");
    if (form.get("client_id") !== found.aud) return refuse("Invalid IdToken Audience.");
    if ((found.exp ?? 0) * 1000 < Date.now()) return refuse("IdToken expired.");
    return Response.json(found);
  };
  return (idToken: string, channelId: string) => checkIdToken(idToken, channelId, fetcher as typeof fetch);
}
