import { z } from "zod";
import { idField } from "@/features/common/form";
import { readDay } from "./taken-at";
import type { FormState } from "@/features/common/types";
import { MAX_PHOTOS_AT_ONCE } from "./types";

/** `day` empty: the day is not known. */
const photoDaySchema = z.object({
  photos: z.array(idField).min(1).max(MAX_PHOTOS_AT_ONCE),
  day: z.string().transform((text, ctx) => {
    const day = text ? readDay(text) : null;
    if (text && !day) ctx.addIssue({ code: "custom", message: "errors.invalid" });
    return day;
  }),
});

/** Fields: photo (its id, once for each photo), day ("YYYY-MM-DD"). */
export function parsePhotoDay(formData: FormData): { ok: true; data: z.infer<typeof photoDaySchema> } | { ok: false; state: FormState } {
  const parsed = photoDaySchema.safeParse({ photos: formData.getAll("photo"), day: formData.get("day") });
  if (parsed.success) return { ok: true, data: parsed.data };
  const aboutPhotos = parsed.error.issues.some((issue) => issue.path[0] === "photos");
  return { ok: false, state: { ok: false, formError: aboutPhotos ? "errors.noPhotoTicked" : "errors.photoDay" } };
}
