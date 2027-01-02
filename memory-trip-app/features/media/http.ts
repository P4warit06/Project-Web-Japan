// HTTP handlers for the photo routes, written as plain functions with injected dependencies
// so they can be tested without starting Next.js.
import { z } from "zod";
import type { Actor } from "@/features/audit/core";
import { idField, optionalId } from "@/features/common/form";
import { textValues } from "@/features/common/form-values";
import type { CurrentUser } from "@/features/auth/dal";
import type { Db } from "@/lib/db-client";
import { describeError } from "@/lib/security/error-report";
import { isSameOrigin } from "@/lib/security/origin";
import type { RateLimiter } from "@/lib/security/rate-limit";
import type { StorageProvider } from "@/lib/storage/types";
import { createMediaFor, readMediaFileFor } from "./core";
import { MediaError } from "./errors";
import { readTakenAt } from "./taken-at";
import { MAX_UPLOAD_BYTES, type UploadResponse } from "./types";

export type MediaHttpDeps = {
  getUser: () => Promise<CurrentUser | null>;
  db: Db;
  storage: StorageProvider;
  limiter: RateLimiter;
};

// Multipart framing adds a little to the file itself.
const MAX_BODY_BYTES = MAX_UPLOAD_BYTES + 64 * 1024;

const json = (body: UploadResponse, status: number) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const fail = (error: string, status: number) => json({ ok: false, error, status }, status);

/** Takes in one picture, a photo or a ticket. Who sends it, and how much, is checked before anything is read. `fields`: the
 *  other fields of the form. What `save` returns goes into the answer. */
export async function receivePicture<T>(
  request: Request,
  { getUser, limiter }: Pick<MediaHttpDeps, "getUser" | "limiter">,
  fields: z.ZodType<T>,
  save: (actor: Actor, file: Buffer, fields: T) => Promise<object>,
): Promise<Response> {
  if (!isSameOrigin(request)) return fail("errors.invalid", 403);

  const user = await getUser();
  if (!user) return fail("errors.generic", 401);

  if (!(await limiter.allow(user.id))) return fail("errors.tooManyRequests", 429);

  // Refuse oversized bodies before reading them into memory.
  const declared = Number(request.headers.get("content-length"));
  if (!Number.isFinite(declared) || declared <= 0) return fail("errors.invalid", 411);
  if (declared > MAX_BODY_BYTES) return fail("errors.fileTooLarge", 413);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("errors.invalid", 400);
  }

  const file = form.get("file");
  const others = fields.safeParse(textValues(form));
  if (!(file instanceof File) || !others.success) return fail("errors.invalid", 400);
  if (file.size > MAX_UPLOAD_BYTES) return fail("errors.fileTooLarge", 413);
  if (file.size === 0) return fail("errors.unsupportedImage", 415);

  try {
    const actor = { coupleSpaceId: user.coupleSpaceId, userId: user.id };
    const saved = await save(actor, Buffer.from(await file.arrayBuffer()), others.data);
    return json({ ok: true, ...saved }, 201);
  } catch (err) {
    if (err instanceof MediaError) return fail(err.key, err.status);
    console.error("media upload failed:", describeError(err));
    return fail("errors.uploadFailed", 500);
  }
}

const photoFields = z.object({
  tripId: idField,
  memoryId: optionalId,
  // A time that cannot be true is as good as none: a camera with a wrong clock must not cost anybody the photo.
  takenAt: z.string().optional().transform((text) => readTakenAt(text ?? "")),
});

export const handleUpload = (request: Request, deps: MediaHttpDeps): Promise<Response> =>
  receivePicture(request, deps, photoFields, async (actor, file, fields) => ({
    media: await createMediaFor(deps.db, deps.storage, actor, { ...fields, file }),
  }));

type Picture = { data: Buffer; mimeType: string };

const refuse = (text: string, status: number) => new Response(text, { status, headers: { "Cache-Control": "no-store" } });

/** Answers with a picture to whoever is in its book. `read` gets the id of that person's book and says null if the
 *  picture is not in it: one of another book looks exactly like a missing one, both are 404. */
export async function servePicture(
  id: string,
  getUser: MediaHttpDeps["getUser"],
  read: (coupleSpaceId: string) => Promise<Picture | null>,
  caching: Record<string, string> = { "Cache-Control": "no-store" },
): Promise<Response> {
  const user = await getUser();
  if (!user) return refuse("Unauthorized", 401);

  const picture = idField.safeParse(id).success ? await read(user.coupleSpaceId) : null;
  if (!picture) return refuse("Not found", 404);

  return new Response(new Uint8Array(picture.data), {
    headers: {
      "Content-Type": picture.mimeType,
      "Content-Length": String(picture.data.length),
      ...caching,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Content-Disposition": "inline",
    },
  });
}

export async function handleMediaGet(
  request: Request,
  id: string,
  { getUser, db, storage }: Pick<MediaHttpDeps, "getUser" | "db" | "storage">,
): Promise<Response> {
  const size = new URL(request.url).searchParams.get("size") === "thumb" ? "thumb" : "full";
  return servePicture(id, getUser, (coupleSpaceId) => readMediaFileFor(db, storage, coupleSpaceId, id, size), {
    // Bytes for an id never change; "private" keeps shared caches/CDNs from storing a private photo.
    "Cache-Control": "private, max-age=86400",
    // After signing out the cookie is gone, so the browser no longer shows its own copy without asking us.
    Vary: "Cookie",
  });
}
