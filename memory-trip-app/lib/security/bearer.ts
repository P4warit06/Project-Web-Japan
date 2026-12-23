import { createHash, timingSafeEqual } from "node:crypto";

/** Does the request carry "Authorization: Bearer <secret>"? Without a secret nobody gets in. */
export function hasBearer(request: Request, secret: string | undefined): boolean {
  if (!secret) return false;
  // The comparison takes the same time for every wrong value, so nobody can feel their way to the
  // right one. It needs equal lengths, which the hashes have.
  const hash = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(hash(request.headers.get("authorization") ?? ""), hash(`Bearer ${secret}`));
}
