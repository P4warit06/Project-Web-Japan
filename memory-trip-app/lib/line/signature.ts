// LINE signs every webhook call with the channel secret, which only LINE and this server know. A call
// without the right signature is not from LINE.
// https://developers.line.biz/en/docs/messaging-api/verify-webhook-signature/
import { createHmac, timingSafeEqual } from "node:crypto";

/** `body` must be the bytes exactly as they arrived: parsing and writing them again changes them. */
export function isSignedByLine(body: Uint8Array, signature: string | null, channelSecret: string): boolean {
  const expected = createHmac("sha256", channelSecret).update(body).digest();
  const given = Buffer.from(signature ?? "", "base64");
  // The comparison takes the same time for every wrong value, so an attacker cannot feel their way to
  // the right one. It needs equal lengths; the length is no secret.
  return given.length === expected.length && timingSafeEqual(given, expected);
}
