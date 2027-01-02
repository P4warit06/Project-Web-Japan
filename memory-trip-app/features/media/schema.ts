import { z } from "zod";
import { idField, parseForm, switchField, wasField } from "@/features/common/form";
import { createMemorySchema } from "@/features/memories/schema";
import { readDay } from "./taken-at";
import { MAX_PHOTOS_AT_ONCE, NO_MEMORY } from "./types";

/** The ids of the ticked photos: one field `photo` for each. */
const photo = z
  .array(idField)
  .max(MAX_PHOTOS_AT_ONCE)
  .refine((ids) => ids.length > 0, "errors.noPhotoTicked");

/** `day` empty: the day is not known. */
export const photoDaySchema = z.object({
  photo,
  day: z.string().transform((text, ctx) => {
    const day = text ? readDay(text) : null;
    if (text && !day) ctx.addIssue({ code: "custom", message: "errors.photoDay" });
    return day;
  }),
});

export const photoHeartsSchema = z.object({ photo, on: switchField });

/** `was`: for each photo that was in a memory when the page was loaded, in which one. */
const ticked = { tripId: idField, photo, was: wasField(z.record(idField, idField)) };

export const deletePhotosSchema = z.object(ticked);
export const intoMemorySchema = z.object({ ...ticked, into: idField.transform((id) => (id === NO_MEMORY ? null : id)) });
export const memoryWithSchema = createMemorySchema.extend(ticked);

export const parsePhotos = <T>(schema: z.ZodType<T>, formData: FormData) => parseForm(schema, formData, ["photo"]);
