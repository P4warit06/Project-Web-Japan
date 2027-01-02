import { z } from "zod";
import { idField, newIdField, optionalText, requiredDate, requiredText, switchField, wasField } from "@/features/common/form";
import { normalizeTags } from "./tags";
import { MAX_SIDE_LENGTH, MOODS, type Mood } from "./types";

const base = z.object({
  title: requiredText(120),
  content: requiredText(10_000),
  happenedAt: requiredDate,
  mood: z
    .string()
    .trim()
    .optional()
    .transform((v, ctx) => {
      if (!v) return null;
      if (!(MOODS as readonly string[]).includes(v)) {
        ctx.addIssue({ code: "custom", message: "errors.invalid" });
        return null;
      }
      return v as Mood;
    }),
  tags: z
    .string()
    .max(1000)
    .optional()
    .transform((v, ctx) => {
      const tags = normalizeTags(v ?? "");
      if (!tags) {
        ctx.addIssue({ code: "custom", message: "errors.tooLong" });
        return [];
      }
      return tags;
    }),
});

export const createMemorySchema = base.extend({ tripId: idField, newId: newIdField });
export const updateMemorySchema = base.extend({ id: idField, was: wasField(base) });
/** Empty words take them away. */
export const sideSchema = z.object({ id: idField, content: optionalText(MAX_SIDE_LENGTH) });
export const heartSchema = z.object({ id: idField, on: switchField });
export const deleteSchema = z.object({ id: idField });
